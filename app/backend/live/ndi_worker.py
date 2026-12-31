"""Локальный процесс приёма NDI. В stdout отправляет только имена или кадры JPEG."""

import io
import json
import sys
import time

import NDIlib as ndi
from PIL import Image


def capture(device):
    settings = ndi.RecvCreateV3()
    settings.color_format = ndi.RECV_COLOR_FORMAT_BGRX_BGRA
    settings.allow_video_fields = False
    receiver = ndi.recv_create_v3(settings)
    if not receiver:
        return
    try:
        ndi.recv_connect(receiver, device)
        next_frame = 0
        while True:
            kind, video, _, _ = ndi.recv_capture_v2(receiver, 500, True, False, False)
            if kind != ndi.FRAME_TYPE_VIDEO:
                continue
            try:
                if time.monotonic() < next_frame:
                    continue
                next_frame = time.monotonic() + 1 / 20
                if video.FourCC not in (ndi.FOURCC_VIDEO_TYPE_BGRA, ndi.FOURCC_VIDEO_TYPE_BGRX):
                    continue
                image = Image.fromarray(video.data[:, :, :3][:, :, ::-1])
                image.thumbnail((1280, 720))
                buffer = io.BytesIO()
                image.save(buffer, format="JPEG", quality=82)
                frame = buffer.getvalue()
                sys.stdout.buffer.write(len(frame).to_bytes(4, "big") + frame)
                sys.stdout.buffer.flush()
            finally:
                ndi.recv_free_video_v2(receiver, video)
    finally:
        ndi.recv_destroy(receiver)


def run(ip, name):
    config = ndi.FindCreate()
    config.show_local_sources = True
    if ip:
        config.extra_ips = ip
    finder = ndi.find_create_v2(config)
    if not finder:
        return
    try:
        end = time.monotonic() + (9 if name else 3)
        while time.monotonic() < end:
            ndi.find_wait_for_sources(finder, 350)
            devices = ndi.find_get_current_sources(finder)
            for device in devices:
                if name and device.ndi_name == name:
                    capture(device)
                    return
        if not name:
            print(json.dumps(sorted({device.ndi_name for device in devices})))
    finally:
        ndi.find_destroy(finder)


if __name__ == "__main__" and ndi.initialize():
    try:
        run(*sys.argv[1:])
    finally:
        ndi.destroy()
