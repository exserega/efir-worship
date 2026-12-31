"""Отдельный прогон потокового ASR на размеченных WAV."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import platform
import sys
from time import perf_counter, sleep
import wave

from .gigaam_adapter import GigaAM, MODEL, MODEL_FILES, SAMPLE_RATE
from .references import candidates


def replay(path, adapter, packet_ms, realtime):
    frames_per_packet = SAMPLE_RATE * packet_ms // 1000
    adapter.reset()
    previous = ()
    events = []
    elapsed_compute = 0.0
    sample_count = 0

    with wave.open(str(path), "rb") as wav:
        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, SAMPLE_RATE):
            raise ValueError(f"Нужен WAV PCM mono 16-bit, 16 кГц: {path}")
        if not wav.getnframes():
            raise ValueError(f"Пустой WAV: {path}")
        started = perf_counter()
        final = False
        while not final:
            chunk = wav.readframes(frames_per_packet)
            final = not chunk
            sample_count += len(chunk) // 2
            audio_elapsed = sample_count / SAMPLE_RATE
            if realtime:
                sleep(max(0, started + audio_elapsed - perf_counter()))
            before_compute = perf_counter()
            transcript = adapter.finish() if final else adapter.feed(chunk)
            elapsed_compute += perf_counter() - before_compute
            current = candidates(transcript)
            if previous != current:
                events.append({
                    "audio_ms": round(audio_elapsed * 1000, 1),
                    "elapsed_ms": round((perf_counter() - started) * 1000, 1),
                    "references": list(current),
                    "final": final,
                })
                previous = current

    return {
        "audio_sha256": file_sha256(path),
        "audio_ms": round(audio_elapsed * 1000, 1),
        "compute_ms": round(elapsed_compute * 1000, 1),
        "rtf": round(elapsed_compute / audio_elapsed, 4),
        "transcript": transcript,
        "references": list(current),
        "candidate_events": events,
    }


def file_sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def first_correct_delay(case, result, realtime):
    if not realtime or not case["expected"] or "reference_end_ms" not in case:
        return None
    for event in result["candidate_events"]:
        if event["references"] == case["expected"]:
            return round(event["elapsed_ms"] - case["reference_end_ms"], 1)
    return None


def score(cases):
    expected = sum(len(case["expected"]) for case in cases)
    proposed = sum(len(case["references"]) for case in cases)
    correct = sum(len(set(case["expected"]) & set(case["references"])) for case in cases)
    delays = sorted(case["delay_ms"] for case in cases if case["delay_ms"] is not None)
    return {
        "cases": len(cases),
        "exact_cases": sum(case["expected"] == case["references"] for case in cases),
        "precision": correct / proposed if proposed else None,
        "recall": correct / expected if expected else None,
        "false_candidates_on_negatives": sum(
            any(event["references"] for event in case["candidate_events"])
            for case in cases if not case["expected"]
        ),
        "delay_samples": len(delays),
        "delay_p50_ms": delays[math.ceil(len(delays) * 0.5) - 1] if delays else None,
        "delay_p95_ms": delays[math.ceil(len(delays) * 0.95) - 1] if delays else None,
    }


def read_manifest(path: Path) -> list[dict]:
    cases = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(cases, list) or not cases:
        raise ValueError("Манифест должен содержать непустой список записей")
    for case in cases:
        if not isinstance(case, dict) or not isinstance(case.get("audio"), str) or not (
            isinstance(case.get("expected"), list) and all(isinstance(ref, str) for ref in case["expected"])
        ):
            raise ValueError("Для каждой записи укажите audio и список expected")
        delay = case.get("reference_end_ms")
        if "reference_end_ms" in case and (type(delay) not in (int, float) or not math.isfinite(delay) or delay < 0):
            raise ValueError("reference_end_ms должен быть конечным числом не меньше нуля")
    return cases


def run(args):
    cases = read_manifest(args.manifest)
    started = perf_counter()
    adapter = GigaAM(args.model_dir, args.device, args.context_ms)
    model_load_ms = round((perf_counter() - started) * 1000, 1)
    results = []
    for case in cases:
        audio = args.manifest.parent / case["audio"]
        result = replay(audio, adapter, args.packet_ms, args.realtime)
        if case.get("reference_end_ms", 0) > result["audio_ms"]:
            raise ValueError(f"reference_end_ms выходит за границы WAV: {audio}")
        results.append({**case, **result, "delay_ms": first_correct_delay(case, result, args.realtime)})

    return {
        "model": MODEL,
        "model_sha256": {name: file_sha256(args.model_dir / name) for name in MODEL_FILES},
        "manifest_sha256": file_sha256(args.manifest),
        "platform": platform.platform(),
        "python": platform.python_version(),
        "torch": adapter.torch.__version__,
        "device": args.device,
        "context_ms": args.context_ms,
        "packet_ms": args.packet_ms,
        "realtime": args.realtime,
        "model_load_ms": model_load_ms,
        "summary": score(results),
        "cases": results,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--device", choices=("cpu", "cuda"), default="cpu")
    parser.add_argument("--context-ms", choices=(160, 320, 640), type=int, default=160)
    parser.add_argument("--packet-ms", choices=(160, 320, 640), type=int, default=160)
    parser.add_argument("--realtime", action="store_true")
    args = parser.parse_args()
    try:
        result = run(args)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        with args.out.open("x", encoding="utf-8") as stream:
            json.dump(result, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
    except (OSError, ValueError, RuntimeError, wave.Error, ModuleNotFoundError) as error:
        print(f"Стенд ASR: {error}", file=sys.stderr)
        return 1
    print(json.dumps(result["summary"], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
