"""Prepare local web-compatible copies of referenced MOV and AVI files. Requires PyAV and FFmpeg."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory


def converted_path(source, directory):
    with source.open("rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    return directory / (digest + ".mp4")


def prepare(source, directory, ffmpeg):
    import av

    with av.open(str(source)) as original:
        if len(original.streams.video) != 1 or len(original.streams.audio) > 1:
            raise ValueError("Несколько дорожек требуют выбора")
        video = original.streams.video[0].codec_context
        if video.format.name != "yuv420p" or video.color_trc not in (1, 2):
            raise ValueError("Глубина цвета, прозрачность или HDR требуют сверки")
        audio = original.streams.audio
        audio_codec = audio[0].codec_context.name if audio else None
        duration = original.duration
        copy_video = video.name == "h264"
        dimensions = (video.width, video.height)

    target = converted_path(source, directory)
    if target.is_file():
        return
    with TemporaryDirectory(dir=directory) as tmp:
        partial = Path(tmp) / "encoded.mp4"
        video_options = ["-c:v", "copy"] if copy_video else [
            "-vf", "bwdif=mode=send_frame:deint=interlaced", "-c:v", "libx264",
            "-preset", "veryfast", "-crf", "17", "-threads", "4", "-pix_fmt", "yuv420p",
        ]
        audio_options = ["-c:a", "copy"] if audio_codec in (None, "aac") else ["-c:a", "aac", "-b:a", "256k"]
        subprocess.run([ffmpeg, "-v", "error", "-nostdin", "-noautorotate", "-i", str(source),
                        "-map", "0:v:0", "-map", "0:a:0?", *video_options, *audio_options,
                        "-movflags", "+faststart", str(partial)], check=True)
        with av.open(str(partial)) as converted:
            track = converted.streams.video[0].codec_context
            if ((track.width, track.height) != dimensions or track.name != "h264" or
                    bool(converted.streams.audio) != bool(audio_codec) or not converted.duration or
                    (duration and abs(duration - converted.duration) > 2 * av.time_base)):
                raise ValueError("Размер, длительность или дорожки копии разошлись с исходником")
            next(converted.decode(video=0))
        partial.replace(target)


def sources(node):
    for item in node.get("items", {}).get("items", []):
        for action in item.get("cue", {}).get("actions", []):
            link = action.get("media", {}).get("element", {}).get("url", {}).get("local", {})
            if action.get("isEnabled") and link.get("root") == "ROOT_SHOW" and link.get("path"):
                yield link["path"]
    for child in node.get("playlists", {}).get("playlists", []):
        yield from sources(child)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("document", type=Path)
    parser.add_argument("show_root", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--ffmpeg", required=True)
    args = parser.parse_args()
    root = args.show_root.resolve()
    args.destination.mkdir(parents=True, exist_ok=True)
    tree = json.loads(args.document.read_text("utf8"))
    for name in sorted(set(sources(tree["rootNode"]))):
        path = (root / name).resolve()
        if path.is_relative_to(root) and path.is_file() and path.suffix.lower() in (".mov", ".avi"):
            try:
                prepare(path, args.destination, args.ffmpeg)
                print("Готово", name, flush=True)
            except (ValueError, OSError, subprocess.SubprocessError) as error:
                print("Пропуск", name, error, flush=True)
