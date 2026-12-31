from contextlib import chdir
from pathlib import Path


MODEL = "v4_rnnt"
SAMPLE_RATE = 16_000
HEADS = ("e2e", "raw")
MODEL_FILES = (f"{MODEL}.ckpt", *(f"{MODEL}_{head}_tokenizer.model" for head in HEADS))


class GigaAM:
    """Потоковый RNN-T с двумя выходами и локальными файлами модели."""

    def __init__(self, model_dir: Path, device: str, context_ms: int, *, on_loading=None):
        model = model_dir.resolve() / MODEL_FILES[0]
        for name in MODEL_FILES:
            if not model.with_name(name).is_file():
                raise FileNotFoundError(f"Не найден файл модели: {model.with_name(name)}")

        import gigaam
        import numpy
        import torch

        if on_loading:
            on_loading()
        if device == "cpu":
            torch.set_num_threads(min(4, torch.get_num_threads()))
        self.numpy = numpy
        self.torch = torch
        # SentencePiece on Windows can fail on Cyrillic absolute paths.
        # GigaAM resolves the tokenizers relative to the checkpoint path.
        with chdir(model.parent):
            self.stream = gigaam.load_model(
                f"./{model.name}", device=device, streaming=True, future_context_ms=context_ms,
                word_timestamps=True,
            )
        self.reset()

    def reset(self):
        self.stream.reset_state()
        self.text = dict.fromkeys(HEADS, "")

    def feed(self, pcm: bytes) -> dict[str, str]:
        samples = self.numpy.frombuffer(pcm, dtype="<i2").astype(self.numpy.float32) / 32768
        return self._append(self.stream.transcribe_partial(self.torch.from_numpy(samples)))

    def finish(self) -> dict[str, str]:
        return self._append(self.stream.flush())

    def _append(self, results) -> dict[str, str]:
        for head in HEADS:
            self.text[head] += results[head].text
        return self.text.copy()
