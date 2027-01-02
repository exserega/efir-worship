"""Рабочий процесс распознавания. PCM16LE из stdin, события JSON Lines в stdout."""

import argparse
import json
import os
from pathlib import Path
import sys

from .phrase import PhraseRecognizer
from .utterance import PACKET_BYTES, Utterance


def emit(kind, **fields):
    print(json.dumps({"type": kind, **fields}), flush=True)


def configure_live_worker():
    # numpy здесь только переводит отсчёты, отдельный поток на каждое ядро ему не нужен.
    os.environ["OPENBLAS_NUM_THREADS"] = "1"
    if sys.platform == "win32":
        import ctypes

        kernel = ctypes.WinDLL("kernel32")
        kernel.GetCurrentThread.restype = ctypes.c_void_p
        kernel.SetThreadPriority.argtypes = (ctypes.c_void_p, ctypes.c_int)
        # THREAD_PRIORITY_ABOVE_NORMAL только для потока распознавания.
        kernel.SetThreadPriority(kernel.GetCurrentThread(), 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument("--framed", action="store_true")
    args = parser.parse_args()

    configure_live_worker()
    emit("startup", stage="weights")
    model = PhraseRecognizer(args.model_dir)
    emit("startup", stage="warmup")
    silence = bytes(PACKET_BYTES)
    for _ in range(3):
        model.feed(silence)
    model.finish()
    model.reset()
    stream = Utterance(model)
    emit("ready")
    last = None
    while True:
        if args.framed:
            command = sys.stdin.buffer.read(1)
            if not command:
                break
            if command == b"R":
                model.reset()
                stream = Utterance(model)
                last = None
                emit("reset")
                continue
            if command != b"A":
                raise ValueError("Неизвестная команда распознавания")
        pcm = sys.stdin.buffer.read(PACKET_BYTES)
        if not pcm:
            break
        if heads := stream.feed(pcm):
            emit("segment", heads=heads)
            last = None
        elif args.framed and stream.partial != last and stream.partial:
            last = stream.partial
            emit("partial", heads=last)
        emit("ack")
    if heads := stream.finish():
        emit("segment", heads=heads)


if __name__ == "__main__":
    main()
