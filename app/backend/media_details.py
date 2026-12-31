"""Чтение технических данных только для открытого в свойствах файла."""

import json
import math
import subprocess
from fractions import Fraction
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel


class MediaDetails(BaseModel):
    path: str
    codec: str | None = None
    fps: float | None = None
    dynamic_range: str | None = None
    pixel_format: str | None = None
    timestamps: list[float] | None = None


def parse_details(path, data):
    stream = data["streams"][0]
    transfer = stream.get("color_transfer")
    ranges = {"smpte2084": "HDR · PQ", "arib-std-b67": "HDR · HLG",
              "bt709": "SDR", "smpte170m": "SDR", "iec61966-2-1": "SDR"}
    details = MediaDetails(path=str(path), codec=stream.get("codec_name"),
                           dynamic_range=ranges.get(transfer), pixel_format=stream.get('pix_fmt'))
    for key in ("avg_frame_rate", "r_frame_rate"):
        try:
            fps = float(Fraction(stream.get(key, "")))
        except (ValueError, ZeroDivisionError, OverflowError):
            continue
        if 0 < fps <= 1000:
            details.fps = fps
            break
    packets = data.get("packets", [])
    if 1 < len(packets) < 120000:
        # Метки показа, а не порядок декодирования B-кадров.
        times = sorted({float(p["pts_time"]) for p in packets if "pts_time" in p})
        if times and all(math.isfinite(t) for t in times):
            details.timestamps = [round(t - times[0], 6) for t in times]
    return details


@lru_cache(maxsize=4)
def file_details(path: Path, modified: int):
    try:
        result = subprocess.run([
            "ffprobe", "-v", "error", "-protocol_whitelist", "file", "-select_streams", "v:0",
            "-read_intervals", "%+#120000", "-show_entries",
            "stream=codec_name,pix_fmt,avg_frame_rate,r_frame_rate,color_transfer:packet=pts_time",
            "-of", "json", str(path),
        ], capture_output=True, check=True, timeout=8,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return parse_details(path, json.loads(result.stdout))
    except (OSError, subprocess.SubprocessError, ValueError, IndexError, KeyError, TypeError):
        return MediaDetails(path=str(path))
