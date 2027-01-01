"""Streaming English transducer. Imported only by the optional English worker."""
from contextlib import chdir
from pathlib import Path

from .gigaam_adapter import SAMPLE_RATE


class EnglishRecognizer:
    def __init__(self, directory: Path):
        import numpy as np
        import sherpa_onnx

        self.np = np
        # The native reader loses non-English paths such as C:\Users\Сергей and leaves the token table empty.
        with chdir(directory):
            self.recognizer = sherpa_onnx.OnlineRecognizer.from_transducer(
                tokens="tokens.txt", encoder="encoder.onnx", decoder="decoder.onnx", joiner="joiner.onnx",
                sample_rate=SAMPLE_RATE, num_threads=2, provider="cpu",
            )
        self.reset()

    def reset(self):
        self.stream = self.recognizer.create_stream()

    def decode(self):
        while self.recognizer.is_ready(self.stream):
            self.recognizer.decode_stream(self.stream)
        text = self.recognizer.get_result(self.stream).strip().lower()
        return {"raw": text} if text else None

    def feed(self, pcm):
        samples = self.np.frombuffer(pcm, dtype="<i2").astype(self.np.float32) / 32768
        self.stream.accept_waveform(SAMPLE_RATE, samples)
        return self.decode()

    def finish(self):
        # Flush the last chunk even when the operator stops mid-stream.
        self.stream.accept_waveform(SAMPLE_RATE, self.np.zeros(SAMPLE_RATE // 2, dtype=self.np.float32))
        self.stream.input_finished()
        return self.decode()
