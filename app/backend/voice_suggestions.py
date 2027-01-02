from difflib import SequenceMatcher
import re

from scripture import english_speech
from scripture.commands import VerseRequest, split_version, verse_request
from scripture.grammar import Address
from scripture.numbers import spelled
from scripture.quotes import eligible, english_excerpt, excerpt, query_groups, rank_quote
from scripture.resolve import SpeechContext, interpret


def begins(verses, word):
    """"Chapter eleven twenty eight come to me": the speaker reads the verse, so the number counts nothing."""
    return any(word in re.findall(r"[^\W\d_]+", verse["text"].lower().replace("ё", "е"))[:3] for verse in verses)


class VoiceSuggestions:
    def __init__(self, store, language="ru"):
        self.language = language
        self.english = language == "en"
        self.context_factory = english_speech.EnglishContext if self.english else SpeechContext
        self.store = store
        self.speech = self.context_factory()
        self.active = None
        self.translation = None
        self.active_translation = None
        self.context = None
        self.notice = None

    def translations(self):
        return self.store.spoken_translations(self.language)

    def settings(self, reference, translation, *, active_translation=None, active_text=None, context=None):
        if translation and translation not in self.store.translations():
            raise ValueError("Неизвестный перевод")
        self.speech = self.context_factory()
        self.context = context
        self.translation = translation
        self.active = self.active_translation = None
        if not reference:
            return
        decision = english_speech.parse(reference) if self.english else interpret(reference)
        if len(decision.addresses) != 1:
            return
        address = decision.addresses[0]
        # Фильтр подсказок может отличаться от уже показанного перевода.
        versions = self.verses(address, active_translation)
        if active_text is not None:
            versions = [row for row in versions if row["text"] == active_text]
        if len(versions) == 1:
            self.active = address
            self.active_translation = versions[0]["translation"]
        elif versions and active_text is None:
            # Старый клиент передаёт только адрес и фильтр.
            self.active = address
            self.active_translation = translation

    def requested_verse(self, request: VerseRequest):
        if not self.active:
            self.notice = "Сначала покажите стих из Библии."
            return []
        target = request.translation or self.active_translation
        if request.direction == "current" and target == self.active_translation:
            self.notice = "Этот перевод уже на экране."
            return []
        if target and target not in self.store.translations():
            self.notice = f"Перевод «{target}» не установлен."
            return []
        if not target:
            self.notice = "Уточните перевод показанного стиха."
            return []
        rows = self.store.verse_neighbors(self.active.reference)
        row = next((r for r in rows if r["current"]["translation"] == target), None)
        verse = row and row[request.direction]
        if not verse:
            self.notice = f"В переводе «{target}» нет подходящего стиха."
            return []
        intent = "translation" if request.direction == "current" else request.direction
        return [{"reference": verse["reference"], "verses": [verse], "intent": intent, "evidence": "context"}]

    def segment(self, heads):
        self.notice = None
        command = english_speech.verse_request if self.english else verse_request
        requests = [command(text) for text in heads.values() if text.strip()]
        self.is_command = any(requests)
        if self.is_command:
            # Не достраиваем команду фрагментами незаконченного адреса.
            self.speech = self.context_factory()
            if len(set(requests)) != 1:
                self.notice = "Команда распознана неоднозначно."
                return []
            return self.requested_verse(requests[0])
        decision = self.speech.accept(heads, self.active)
        if decision.expected_action == "dismiss":
            return []
        if decision.addresses:
            versions = {None} if self.english else {split_version(text)[1] for text in heads.values() if text.strip()}
            if len(versions) > 1:
                self.notice = "Не удалось однозначно определить перевод."
                return []
            requested = versions.pop()
            if requested and requested not in self.store.translations():
                self.notice = f"Перевод «{requested}» не установлен."
                return []
            result = []
            for address in decision.addresses:
                intent = decision.intent
                if requested and address == self.active and requested != self.active_translation:
                    intent = "translation"
                verses = self.verses(address, requested or self.translation)
                evidence = "exact" if decision.counted and begins(verses, decision.counted) else decision.evidence
                result.append({"reference": address.reference, "verses": verses, "evidence": evidence, "intent": intent})
            return result
        if decision.intent == "pending":
            return None
        matches = self.quote(heads)
        return matches or None

    def verses(self, address: Address, translation=None):
        amounts = sum(last - first + 1 for first, last in address.spans)
        if amounts > 60:
            return []
        translations = {}
        for ref in address.verses:
            for row in self.store.exact_verses(ref, translation):
                translations.setdefault(row["translation"], []).append(row["text"])
        count = len(address.verses)
        results = []
        for translation, texts in translations.items():
            merged = "\n".join(texts)
            if len(texts) == count and len(merged) <= 1600:
                results.append({"translation": translation, "reference": address.reference, "text": merged})
        return results

    def quote(self, heads):
        tokenize = english_excerpt if self.english else excerpt
        raw = tokenize(heads.get("raw", ""))
        formatted = tokenize(heads.get("e2e", ""))
        tokens = formatted or raw
        # A continuous English reading can exceed the quote ranker's 26-word limit.
        # Use the last complete phrase to keep the live suggestion close to the speaker.
        if self.english and len(tokens) > 26:
            tokens = tokens[-12:]
        if not eligible(tokens):
            return []
        if raw and formatted and SequenceMatcher(a=raw, b=formatted, autojunk=False).ratio() < 0.7:
            return []
        if not self.english:
            # Числа в Библии записаны словами. Сами по себе цифры не делают фразу достаточно длинной.
            tokens = excerpt(spelled(heads.get("e2e", "").strip() or heads.get("raw", "")))[-26:]
        rows = self.store.quote_pool(tokens, self.translation, query_groups(tokens))
        matches = {}
        for verse, stats in rank_quote(tokens, rows, tokenize):
            if self.english and not stats["exact"] and stats["consecutive"] < 4:
                continue
            reference = verse["reference"]
            if reference not in matches and len(matches) >= 3:
                continue
            match = matches.setdefault(reference, {
                "reference": reference, "verses": [], "quote_stats": {}, "intent": "quote",
                "evidence": "quote" if stats["exact"] else "similar_quote",
            })
            match["verses"].append(verse)
            match["quote_stats"][verse["translation"]] = stats
        return list(matches.values())
