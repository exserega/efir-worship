"""Проверка скрытых окон Windows только на изолированном сервере."""

import argparse
import os
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

from local_preview import preview


def song_samples():
    from backend.library_repository import SLIDES
    from backend.song_index import words, tracks

    with closing(sqlite3.connect(Path(os.environ["EFIR_DB_PATH"]).as_uri() + "?mode=ro", uri=True)) as db:
        state = json.loads(db.execute("SELECT document FROM state").fetchone()[0])
        plan = {item["presentation_id"] for item in state["library"]["items"]}
        samples = {}
        page = {slide["id"]: words(slide["text"]) for slide in state["plan"]
                if slide["kind"] == "song" and not slide.get("disabled")}
        starters = [(key, line) for key, line in page.items() if len(line) >= 3 and len(line[0]) >= 5]
        unique_start = next(((key, line[:3]) for key, line in starters
                             if sum(line[0] in other for other in page.values()) == 1), None)
        single = next(((key, line[0]) for key, line in page.items() if len(line) == 1
                       and sum(other == line for other in page.values()) == 1), None)
        repeated = next((line[:2] for _, line in starters
                         if line[:1] not in page.values()
                         and sum(other[:2] == line[:2] for other in page.values()) >= 2), None)
        songs_only = set()
        for key, raw in db.execute("SELECT id, slides FROM presentations"):
            slides = SLIDES.validate_json(raw)
            if slides and all(slide.kind == "song" for slide in slides):
                songs_only.add(key)
            for slide in slides:
                for track, text in tracks(slide):
                    tokens = words(text)
                    if track == 0 and len(tokens) >= 4:
                        samples.setdefault(" ".join(tokens[:8]), []).append((key, slide.id))
        repeats = next((q for q, ids in samples.items() if len(ids) > 1), None)
        unique = [(q, ids[0]) for q, ids in samples.items() if len(ids) == 1]
        if not unique:
            raise ValueError("Для проверки нужна хотя бы одна неповторяющаяся песенная строка из четырёх слов")
        outside = songs_only - plan - {state["library"]["presentation_id"]}
        query, (key, target) = next((row for row in unique if row[1][0] in outside), unique[0])
        other = next((q for q, (song, _) in unique if song in outside and len(q.split()) >= 6), None)
        return json.dumps(dict(query=query, slide=target, presentation=key, repeats=repeats, other=other,
                               starter=unique_start, common=repeated, single=single))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--library", type=Path)
    parser.add_argument("--songs", type=Path, help="Каталог снимков проверки поиска песен")
    parser.add_argument("--voice-wav", type=Path, help="Локальный образец фразы из открытой песни")
    parser.add_argument("--repeat-phrase", help="Фраза с повторами в другой песне и одинаковым продолжением")
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    if (args.library or args.baseline or args.voice_wav) and not args.songs:
        parser.error("База и исходные снимки задаются только вместе с --songs")
    project = Path(__file__).resolve().parent / "windows"
    build = (args.songs.resolve().parent if args.songs else args.dist.resolve().parent) / "native"
    run(["dotnet", "build", str(project), "-c", "Release", "-o", str(build)], check=True)
    env = dict(os.environ)
    if args.songs:
        env.update(WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--disable-features=CalculateNativeWinOcclusion",
                   EFIR_SONG_CHECK=str(args.songs.resolve()), EFIR_BASELINE=str(int(args.baseline)))
    if args.repeat_phrase:
        if not args.voice_wav:
            parser.error("Для проверки повторов нужен --voice-wav")
        env["EFIR_REPEAT_PHRASE"] = args.repeat_phrase
    if args.voice_wav:
        env["EFIR_SONG_WAV"] = str(args.voice_wav.resolve(strict=True))
        env["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] += " --use-fake-device-for-media-stream"
    with TemporaryDirectory(ignore_cleanup_errors=True) as profile, preview(args.dist.resolve(), args.library) as url:
        env["WEBVIEW2_USER_DATA_FOLDER"] = profile
        if args.songs and not args.baseline:
            env["EFIR_SONG_SAMPLE"] = song_samples()
        command = [str(build / "OutputCheck.exe"), url]
        if args.voice_wav:
            run(command, check=True, timeout=45, env={**env, "EFIR_MIC_FIRST": "1"})
        run(command, check=True, timeout=155, env=env)


if __name__ == "__main__":
    main()
