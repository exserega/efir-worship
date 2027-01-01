"""Rebuild the English editions offline from the pinned eBible verse-per-line archives."""
import argparse
import hashlib
import json
import lzma
from pathlib import Path
import re
from zipfile import ZipFile

from backend.domain import Translation
from scripture.english import ENGLISH, ORDER

HERE = Path(__file__).resolve().parent
BOOKS = dict(zip(ORDER, ENGLISH, strict=True))


def convert(entry, source):
    if hashlib.sha256(source).hexdigest() != entry["vpl_sha256"]:
        raise ValueError(f"Unexpected source version for {entry['vpl']}")
    verses = []
    seen = set()
    books = {}
    for line in source.decode("utf-8-sig").splitlines():
        code, number, text = line.split(" ", 2)
        if code not in BOOKS or not re.fullmatch(r"[1-9][0-9]*:[1-9][0-9]*", number):
            raise ValueError(f"Invalid address: {code} {number}")
        address = f"{BOOKS[code]} {number}"
        if address in seen:
            raise ValueError(f"Duplicate address: {address}")
        seen.add(address)
        if text.strip():
            books[code] = None
            verses.append(dict(reference=address, text=text))
    if list(books) != ORDER or len(verses) != entry["verses"]:
        raise ValueError(f"Unexpected books or verse count for {entry['vpl']}")
    data = dict(translation=entry["translation"], verses=verses)
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    if Translation.model_validate_json(raw).model_dump() != data:
        raise ValueError("Import would alter the source text")
    return raw


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archives", type=Path, help="Directory containing the three VPL ZIPs")
    parser.add_argument("--check", action="store_true", help="Compare JSON without writing any files")
    args = parser.parse_args()
    for entry in json.loads((HERE / "catalog.json").read_text(encoding="utf-8")):
        if "vpl" not in entry:
            continue
        stem = entry["vpl"]
        with ZipFile(args.archives / f"{stem}.zip") as archive:
            raw = convert(entry, archive.read(f"{stem}.txt"))
        target = HERE / entry["file"]
        if args.check:
            if lzma.decompress(target.read_bytes()) != raw:
                raise ValueError(f"Content mismatch for {target.name}")
        else:
            target.write_bytes(lzma.compress(raw))
        print(f"{target.name}: {entry['verses']} entries")


if __name__ == "__main__":
    main()
