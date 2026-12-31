"""Проверка NDI на синтетических цветовых полосах без подключения оборудования."""
import asyncio
from io import BytesIO
from pathlib import Path
import sys
from uuid import uuid4

import NDIlib as ndi
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.live.ndi import discover, receive


class Preview:
    async def status(self, *_):
        pass

    def publish(self, data):
        image = Image.open(BytesIO(data))
        assert image.size == (320, 180)
        assert image.getpixel((50, 50))[0] > 200 and image.getpixel((260, 50))[2] > 200
        self.ready.set()


async def check(sender):
    name = ndi.send_get_source_name(sender).ndi_name
    preview = Preview()
    preview.ready = asyncio.Event()
    frame = ndi.VideoFrameV2()
    pixels = np.zeros((180, 320, 4), dtype=np.uint8)
    pixels[:, :160, 2] = 255
    pixels[:, 160:, 0] = 255
    frame.data = pixels
    frame.FourCC = ndi.FOURCC_VIDEO_TYPE_BGRX
    frame.frame_format_type = ndi.FRAME_FORMAT_TYPE_PROGRESSIVE
    assert name in await discover("127.0.0.1")
    task = asyncio.create_task(receive(preview, name, "127.0.0.1"))
    try:
        async with asyncio.timeout(15):
            while not preview.ready.is_set():
                if task.done():
                    task.result()
                ndi.send_send_video_v2(sender, frame)
                await asyncio.sleep(.04)
        print("Обнаружение NDI и приём цветных кадров 320×180 работают.")
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


if __name__ == "__main__":
    assert ndi.initialize()
    config = ndi.SendCreate()
    config.ndi_name = "Efir Test " + uuid4().hex[:6]
    sender = ndi.send_create(config)
    try:
        asyncio.run(check(sender))
    finally:
        ndi.send_destroy(sender)
        ndi.destroy()
