"""Локальный индекс библиотеки. Изменения затрагивают только сохранённые презентации."""

from contextlib import closing
from pathlib import Path
import logging
import sqlite3
from threading import Lock

from pydantic import BaseModel, Field

from backend.library_models import LibraryView
from backend.library_repository import SLIDES
from backend.song_index import SongIndex, english_vowels, refrain_key, words


class SongQuery(BaseModel, extra="forbid"):
    live: bool = False
    text: str = Field(min_length=1, max_length=400)
    anchor: str | None = Field(default=None, max_length=160)


class SongPosition(BaseModel):
    slide_id: str
    number: int
    section: str
    excerpt: str


class SongHit(SongPosition):
    presentation_id: str
    title: str
    next_slide: SongPosition | None = None
    additional: bool
    following: str | None = None
    exact_words: int
    word_count: int


class SongResults(BaseModel):
    hits: list[SongHit]
    total: int
    tied: int


class SongSearch:
    def __init__(self, database: Path):
        self.uri = database.resolve().as_uri() + "?mode=ro"
        self.guard = Lock()
        self.version = -1
        self.catalog: dict[str, tuple[str, SongIndex]] = {}
        self.refrains: dict[tuple[str, str], tuple[str, str, str] | None] = {}

    def warmup(self, version: int):
        try:
            with self.guard:
                self.refresh(version)
        except Exception as error:
            # Не выводим в журнал содержимое слайдов при ошибке разбора.
            logging.getLogger(__name__).warning(
                "Подготовка индекса песен прервана (%s). Повторим при поиске.", type(error).__name__)

    def refresh(self, version: int):
        if version <= self.version:
            return
        catalog = {}
        with closing(sqlite3.connect(self.uri, uri=True)) as db:
            for key, raw in db.execute("SELECT id, slides FROM active_presentations"):
                old = self.catalog.get(key)
                catalog[key] = old if old and old[0] == raw else (raw, SongIndex(SLIDES.validate_json(raw)))
        refrains = {}
        for _, index in catalog.values():
            for phrase in index.refrains:
                key = refrain_key(*phrase)
                # Две разные записи с одним звучанием не подменяем друг другом.
                if refrains.setdefault(key, phrase) != phrase:
                    refrains[key] = None
        self.refrains = refrains
        self.catalog = catalog
        self.version = version

    def search(self, request: SongQuery, library: LibraryView, version: int) -> SongResults:
        tokens = words(request.text)[-16:]
        if not tokens:
            return SongResults(hits=[], total=0, tied=0)
        with self.guard:
            self.refresh(version)
            catalog = self.catalog
            refrains = self.refrains
        # Only stretched words trigger a lookup. Do not merge real double vowels.
        def known(word: str) -> bool:
            return any(word in index.postings for _, index in catalog.values())

        tokens = [english_vowels(token, known) for token in tokens]
        if not request.live:
            return self.rank(tokens, library, request.anchor, catalog)
        heard = tokens.copy()
        if refrains:
            for i in range(len(heard) - 2):
                phrase = refrains.get(refrain_key(*heard[i:i+3]))
                if phrase:
                    tokens[i:i+3] = phrase
        # После импровизации или смены песни ищем более короткое окончание фразы.
        for length in dict.fromkeys([len(tokens), 10, 7, 5, 4, 3]):
            if length > len(tokens) or length < 3:
                continue
            result = self.rank(tokens[-length:], library, request.anchor, catalog, heard[-length:])
            if result.hits:
                # Длинный хвост предыдущей песни может поглотить четыре новых
                # слова как ошибки. Проверяем точное окончание отдельно.
                if length >= 6 and result.hits[0].exact_words <= length - 2:
                    recent = self.rank(tokens[-4:], library, request.anchor, catalog, heard[-4:])
                    if recent.hits and recent.hits[0].exact_words == 4 and recent.tied <= len(recent.hits):
                        latest = recent.hits[:recent.tied]
                        if (all(hit.presentation_id == latest[0].presentation_id for hit in latest)
                                and latest[0].presentation_id != result.hits[0].presentation_id):
                            return recent
                return result
        return SongResults(hits=[], total=0, tied=0)

    @staticmethod
    def rank(tokens, library, slide_id, catalog, heard=None):
        plan = {item.presentation_id for item in library.items}
        candidates = []
        for presentation in library.presentations:
            key = presentation.id
            if key not in catalog:
                continue
            index = catalog[key][1]
            active = key == library.presentation_id
            anchor = index.numbers.get(slide_id) if active else None
            for cost, edits, pos, missed in index.match(tokens, heard):
                # Близость к выбранному слайду влияет лишь на порядок равных совпадений.
                rank = (cost, edits, not active, key not in plan,
                        abs(pos.number - anchor) if anchor else 0, presentation.title, pos.number)
                candidates.append((rank, presentation, pos, len(tokens) - missed))
        candidates.sort(key=lambda row: row[0])
        hits = []
        for _, p, pos, exact in candidates[:50]:
            after = catalog[p.id][1].following.get((pos.slide_id, pos.track))
            hits.append(SongHit(
                presentation_id=p.id, slide_id=pos.slide_id, title=p.title, number=pos.number,
                section=pos.section, excerpt=pos.text, additional=bool(pos.track),
                following=after.text[:160] if after else None,
                next_slide=SongPosition(slide_id=after.slide_id, number=after.number,
                                        section=after.section, excerpt=after.text) if after else None,
                exact_words=exact, word_count=len(tokens),
            ))
        tied = sum(row[0][:2] == candidates[0][0][:2] for row in candidates)
        return SongResults(hits=hits, total=len(candidates), tied=tied)
