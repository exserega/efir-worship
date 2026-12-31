"""Copy tracks referenced by an exported ProPresenter Audio document into a rehearsal library."""
import argparse
import json
import os
import subprocess
from tempfile import TemporaryDirectory
from contextlib import closing
from pathlib import Path

from backend.media import MediaError
from backend.media_playlists import MediaPlaylist, PlaylistEntry
from backend.store import Store
from pilot.import_backgrounds import copy_asset


def copy_track(store, path, ffmpeg):
    with path.open("rb") as source:
        header = source.read(12)
    if header[4:8] != b"ftyp" or header[8:12] == b"M4A " or not ffmpeg:
        return copy_asset(store, path, scope="audio")[0]
    with TemporaryDirectory(dir=store.media.directory.parent) as temp:
        track = Path(temp) / (path.stem + ".m4a")
        subprocess.run([ffmpeg, "-v", "error", "-i", str(path), "-map", "0:a:0", "-c:a", "copy", str(track)], check=True)
        return copy_asset(store, track, scope="audio")[0]


def import_audio(store, document, root, ffmpeg=None):
    root = root.resolve()
    copied = {}
    missing = []

    def visit(node):
        group = MediaPlaylist(id=node["uuid"]["string"], name=node["name"])
        for entry in node.get("items", {}).get("items", []):
            row = PlaylistEntry(key=entry["uuid"]["string"], name=entry["name"])
            try:
                actions = [a for a in entry["cue"]["actions"] if a.get("isEnabled")]
                if len(actions) != 1:
                    raise ValueError("Требуется проверить действия позиции")
                element = actions[0]["media"]["element"]
                audio = element["audio"]
                ref = element["url"]["local"]
                path = (root / ref["path"]).resolve()
                if ref.get("root") != "ROOT_SHOW" or not path.is_relative_to(root):
                    raise ValueError("Внешний путь")
                if path not in copied:
                    copied[path] = copy_track(store, path, ffmpeg)
                row.asset_id = copied[path]
                row.duration = audio.get("transport", {}).get("endPoint")
            except (KeyError, ValueError, OSError, MediaError, subprocess.CalledProcessError) as error:
                row.issue = str(error)
                missing.append(dict(playlist=group.name, item=row.name, issue=row.issue))
            group.entries.append(row)
        group.children = [visit(n) for n in node.get("playlists", {}).get("playlists", [])]
        return group

    nodes = [visit(n) for n in document["rootNode"]["playlists"]["playlists"]]
    with store.db:
        store.db.execute("INSERT OR REPLACE INTO media_playlist_sources VALUES (?,?)",
                         ("ProPresenter/Audio", json.dumps([n.model_dump() for n in nodes], ensure_ascii=False)))
    return missing


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("document", type=Path)
    cli.add_argument("show_root", type=Path)
    cli.add_argument("--ffmpeg")
    cli.add_argument("--report", required=True, type=Path)
    args = cli.parse_args()
    with closing(Store(Path(os.environ["EFIR_DB_PATH"]).resolve(strict=True))) as store:
        missing = import_audio(store, json.loads(args.document.read_text("utf-8-sig")), args.show_root, args.ffmpeg)
    args.report.write_text(json.dumps(missing, ensure_ascii=False, indent=2), encoding="utf8")
