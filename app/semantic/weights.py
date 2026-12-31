"""Проверка закреплённых файлов стенда. Загрузка только по явному --download."""

import argparse
from hashlib import file_digest
from pathlib import Path
from shutil import copyfileobj
from urllib.request import urlopen


MODELS = {
    "USER2-small": ("deepvk", "23f65b34cf7632032061f5cc66c14714e6d4cee4", {
        "model.safetensors": "f4fb765b2302192d3ac2315fd3ee0951f23efca4ad4ad19636b637e81d790529",
        "tokenizer.json": "8bdc337bdee65a5fdb697df1ac7453b2ae5c34c105125eac5f68c87827395c4e",
        "config.json": "ccf3bfc44ddc6eb2184c35347b975c17d1bffe7a63103e5fdc92c6a48adc062c",
    }),
    "multilingual-e5-small": ("intfloat", "614241f622f53c4eeff9890bdc4f31cfecc418b3", {
        "onnx/model_qint8_avx512_vnni.onnx": "dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88",
        "tokenizer.json": "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
    }),
}


def verify(path, expected):
    with path.open("rb") as file:
        if file_digest(file, "sha256").hexdigest() != expected:
            raise ValueError(f"Не совпала контрольная сумма {path}")


def prepare(root, name, download=False):
    owner, revision, files = MODELS[name]
    for filename, expected in files.items():
        path = root / name / filename
        if download and not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            url = f"https://huggingface.co/{owner}/{name}/resolve/{revision}/{filename}"
            tmp = path.with_suffix(path.suffix + ".part")
            with urlopen(url, timeout=120) as response, tmp.open("wb") as dest:
                copyfileobj(response, dest)
            verify(tmp, expected)
            tmp.replace(path)
        else:
            verify(path, expected)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--models", type=Path, default=Path("../.local/models"))
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--model", choices=MODELS)
    args = parser.parse_args()
    for key in ([args.model] if args.model else MODELS):
        prepare(args.models, key, args.download)
        print(key, "OK")
