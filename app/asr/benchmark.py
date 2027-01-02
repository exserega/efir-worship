"""Measures speech recognition on labelled WAV files, packet by packet like the live desk.

    python -m asr.benchmark --language ru --manifest ../.local/prompts/manifest.json --out ../.local/score.json

The manifest lists {"audio": "01.wav", "expected": "Иоанна 3:16"}. "-" means that no verse may appear by itself.
asr/new-prompts.ps1 creates such a folder from text with a voice of Windows.
"""

import argparse
import json
from pathlib import Path
import platform
from time import perf_counter
import wave

from scripture.english_speech import EnglishContext
from scripture.resolve import SpeechContext

from .models import LOCAL, MODELS
from .phrase import PhraseRecognizer
from .utterance import PACKET_BYTES, PACKET_MS, SAMPLE_RATE, Utterance, is_voiced


def packets(path: Path):
    """The recording with a little silence around it. The pause at the end closes the last phrase."""
    with wave.open(str(path), "rb") as source:
        if (source.getnchannels(), source.getsampwidth(), source.getframerate()) != (1, 2, SAMPLE_RATE):
            raise ValueError(f"A mono PCM16 WAV at 16 kHz is needed: {path}")
        sound = bytes(PACKET_BYTES * 2) + source.readframes(source.getnframes())
    sound += bytes(-len(sound) % PACKET_BYTES + PACKET_BYTES * 8)
    return [sound[at:at + PACKET_BYTES] for at in range(0, len(sound), PACKET_BYTES)]


def replay(sound, recognizer, context):
    """Verses that would appear by themselves and verses that wait for the operator, in milliseconds after the last word."""
    recognizer.reset()
    stream = Utterance(recognizer)
    heard, shown, offered, compute = [], {}, {}, 0.0
    spoken = max((number for number, packet in enumerate(sound, 1) if is_voiced(packet)), default=0)
    for number, packet in enumerate(sound, 1):
        started = perf_counter()
        heads = stream.feed(packet)
        took = perf_counter() - started
        compute += took
        if heads:
            heard.append(heads["raw"])
            decision = context.accept(heads)
            # The same rule as frontend/src/scripture/namedVerse.ts.
            certain = (decision.evidence == "exact" and len(decision.addresses) == 1
                       and decision.intent in {"mention", "show", "read"})
            for address in decision.addresses:
                (shown if certain else offered).setdefault(
                    address.reference, round((number - spoken) * PACKET_MS + took * 1000))
    return {"heard": heard, "shown": shown, "offered": offered,
            "load": round(compute * 1000 / (len(sound) * PACKET_MS), 3)}


def score(cases):
    totals = {"references": 0, "shown": 0, "offered": 0, "missed": 0, "other_phrases": 0, "wrong": 0}
    delays = []
    for case in cases:
        verse = case["expected"].removesuffix(" ?")
        totals["wrong"] += bool(case["shown"].keys() - {verse})
        if verse == "-":
            totals["other_phrases"] += 1
            continue
        totals["references"] += 1
        found = next((kind for kind in ("shown", "offered") if verse in case[kind]), "missed")
        totals[found] += 1
        if found != "missed":
            delays.append(case[found][verse])
    return {**totals, "median_delay_ms": sorted(delays)[len(delays) // 2] if delays else None,
            "load": round(sum(case["load"] for case in cases) / len(cases), 3)}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--language", choices=MODELS, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--model-dir", type=Path)
    parser.add_argument("--out", type=Path, help="save every phrase, not only the totals")
    args = parser.parse_args()
    cases = json.loads(args.manifest.read_text(encoding="utf-8-sig"))
    model = args.model_dir or LOCAL / MODELS[args.language].folder
    recognizer = PhraseRecognizer(model)
    context = EnglishContext if args.language == "en" else SpeechContext
    results = [{**case, **replay(packets(args.manifest.parent / case["audio"]), recognizer, context())} for case in cases]
    summary = score(results)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps({"model": model.name, "computer": platform.processor(), "summary": summary,
                                        "cases": results}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(summary))


if __name__ == "__main__":
    main()
