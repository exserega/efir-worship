"""Закреплённые файлы моделей речи: загрузка с проверкой SHA-256. Нужна только стандартная библиотека.

    python -m asr.models en ru
"""

import argparse
from dataclasses import dataclass
import hashlib
from pathlib import Path
import tarfile
from urllib.request import Request, urlopen


LOCAL = Path(__file__).resolve().parents[2] / ".local" / "models"
BLOCK = 1 << 20


@dataclass(frozen=True)
class ModelFile:
    name: str
    source: str  # адрес файла или его имя в архиве
    sha256: str


@dataclass(frozen=True)
class SpeechModel:
    folder: str
    files: tuple[ModelFile, ...]
    archive: str = ""


GIGAAM_V4 = ("https://huggingface.co/csukuangfj/sherpa-onnx-nemo-transducer-punct-giga-am-v4-ru-en-2026-11-28/"
             "resolve/963201ca6ea635f0c37efa8b1d1ab62f9b47cdb1/")
PARAKEET = ("https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/"
            "sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8.tar.bz2")
MODELS = {
    "en": SpeechModel("parakeet-110m", (
        ModelFile("tokens.txt", "tokens.txt",
                  "450e56bd2f036fe5b6aa821865838cc5aa9d8b0106134ce9a9ba0664abe6cd10"),
        ModelFile("decoder.onnx", "decoder.int8.onnx",
                  "f7c331c5504c2e593c76ed22b728e3f554af6c4a383dde862e719ced08b1da19"),
        ModelFile("joiner.onnx", "joiner.int8.onnx",
                  "bf7dff69e9f2cdbe9943d70da358f38b361c115ba0105bae7e908e0d6ec782f6"),
        ModelFile("encoder.onnx", "encoder.int8.onnx",
                  "0f35509ddeb9b39002fb077d979a9fe74f06eb0bc4dd5c34f512f82e5111d657"),
    ), PARAKEET),
    "ru": SpeechModel("gigaam-v4", (
        ModelFile("tokens.txt", GIGAAM_V4 + "tokens.txt",
                  "4af4f59269ff664ea6a55838b12fa0cb5e07bd5e019202b4d38b3fbc9275e923"),
        ModelFile("decoder.onnx", GIGAAM_V4 + "decoder.onnx",
                  "af4b2b18119edd8886f7f1707e425fdf6d33b04fecee10694946c097b75073d2"),
        ModelFile("joiner.onnx", GIGAAM_V4 + "joiner.onnx",
                  "5dd00da87105cefba92ee239a04d6e1fdb8b22c3e8240223aa435da732828aee"),
        ModelFile("encoder.onnx", GIGAAM_V4 + "encoder.int8.onnx",
                  "fb46dc31e87e4984dae9a2505dceb2cb9bf7b45dc12992dd09425dc0a773ce9d"),
    )),
}


def digest(path: Path) -> str:
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def download(url: str):
    return urlopen(Request(url, headers={"User-Agent": "efir"}), timeout=60)


def save(source, file: ModelFile, folder: Path):
    """Пишет во временное имя. Под рабочим именем появляется только проверенный файл."""
    target = folder / file.name
    candidate = target.with_name(target.name + ".partial")
    checksum = hashlib.sha256()
    with candidate.open("wb") as output:
        while block := source.read(BLOCK):
            checksum.update(block)
            output.write(block)
    if checksum.hexdigest() != file.sha256:
        candidate.unlink()
        raise ValueError(f"Контрольная сумма не совпадает: {file.name}")
    candidate.replace(target)


def unpack(archive: str, files, folder: Path):
    """Читает архив по мере загрузки и берёт из него только названные файлы."""
    wanted = {file.source: file for file in files}
    with download(archive) as source, tarfile.open(fileobj=source, mode="r|bz2") as bundle:
        for member in bundle:
            if member.isfile() and (file := wanted.pop(member.name.rsplit("/", 1)[-1], None)):
                save(bundle.extractfile(member), file, folder)
            if not wanted:
                return
    raise ValueError(f"В архиве нет файла: {', '.join(wanted)}")


def install(language: str, root: Path = LOCAL) -> Path:
    model = MODELS[language]
    folder = root / model.folder
    folder.mkdir(parents=True, exist_ok=True)
    missing = [file for file in model.files
               if not (folder / file.name).is_file() or digest(folder / file.name) != file.sha256]
    if missing and model.archive:
        unpack(model.archive, missing, folder)
    elif missing:
        for file in missing:
            with download(file.source) as source:
                save(source, file, folder)
    return folder


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("language", nargs="+", choices=MODELS)
    for chosen in parser.parse_args().language:
        print(f"Ready: {install(chosen)}")
