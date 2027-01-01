"""Закреплённые файлы моделей речи: загрузка с проверкой SHA-256. Нужна только стандартная библиотека.

    python -m asr.models en
"""

import argparse
from dataclasses import dataclass
import hashlib
from pathlib import Path
from urllib.request import Request, urlopen


LOCAL = Path(__file__).resolve().parents[2] / ".local" / "models"
BLOCK = 1 << 20


@dataclass(frozen=True)
class ModelFile:
    name: str
    url: str
    sha256: str


@dataclass(frozen=True)
class SpeechModel:
    folder: str
    title: str
    files: tuple[ModelFile, ...]


ZIPFORMER_EN = ("https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-2023-06-26/"
                "resolve/672fbf1b30579d6585301139bb363f42a0ad4a24/")
MODELS = {
    "en": SpeechModel("zipformer-en", "English · Zipformer", (
        ModelFile("tokens.txt", ZIPFORMER_EN + "tokens.txt",
                  "49e3c2646595fd907228b3c6787069658f67b17377c60aeb8619c4551b2316fb"),
        ModelFile("decoder.onnx", ZIPFORMER_EN + "decoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx",
                  "98da299f471e38bb4e1a8df579b8cc9122d6039576a77e357b3c60f17dd83b02"),
        ModelFile("joiner.onnx", ZIPFORMER_EN + "joiner-epoch-99-avg-1-chunk-16-left-128.int8.onnx",
                  "d944208d660d67c8d72cd2acaeac971fa5ceb8c80e76c1968148846fedd6e297"),
        ModelFile("encoder.onnx", ZIPFORMER_EN + "encoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx",
                  "563fde436d16cf7607cf408cd6b30909819d03162652ef389c2450ced3f45ac1"),
    )),
}


def digest(path: Path) -> str:
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def fetch(file: ModelFile, folder: Path):
    """Скачивает во временное имя. Под рабочим именем появляется только проверенный файл."""
    target = folder / file.name
    if target.is_file() and digest(target) == file.sha256:
        return
    candidate = target.with_name(target.name + ".partial")
    checksum = hashlib.sha256()
    with urlopen(Request(file.url, headers={"User-Agent": "efir"}), timeout=60) as source, candidate.open("wb") as output:
        while block := source.read(BLOCK):
            checksum.update(block)
            output.write(block)
    if checksum.hexdigest() != file.sha256:
        candidate.unlink()
        raise ValueError(f"Контрольная сумма не совпадает: {file.name}")
    candidate.replace(target)


def install(language: str, root: Path = LOCAL) -> Path:
    model = MODELS[language]
    folder = root / model.folder
    folder.mkdir(parents=True, exist_ok=True)
    for file in model.files:
        fetch(file, folder)
    return folder


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("language", choices=MODELS)
    print(f"Ready: {install(parser.parse_args().language)}")
