"""Read one channel of Dante Via Receive over Windows MME."""

import ctypes as c
from ctypes import wintypes as w
from socket import create_connection
import sys

from .gigaam_adapter import SAMPLE_RATE
from .utterance import PACKET_MS


DEVICE_LABEL = "dante via receive"
DEVICE_RATE = 48_000
CHANNELS = 2
SAMPLE_BYTES = 2
CHUNK_BYTES = DEVICE_RATE * PACKET_MS // 1000 * CHANNELS * SAMPLE_BYTES
CALLBACK_EVENT = 0x00050000
HEADER_DONE = 0x00000001


class DeviceCaps(c.Structure):
    _fields_ = [
        ("manufacturer", w.WORD), ("product", w.WORD), ("version", w.UINT),
        ("name", w.WCHAR * 32), ("formats", w.DWORD),
        ("channels", w.WORD), ("reserved", w.WORD),
    ]


class WaveFormat(c.Structure):
    _fields_ = [
        ("tag", w.WORD), ("channels", w.WORD), ("rate", w.DWORD),
        ("bytes_per_second", w.DWORD), ("block_alignment", w.WORD),
        ("bits_per_sample", w.WORD), ("extra_bytes", w.WORD),
    ]


class WaveHeader(c.Structure):
    _fields_ = [
        ("data", c.c_void_p), ("capacity", w.DWORD), ("size", w.DWORD),
        ("user", c.c_size_t), ("flags", w.DWORD), ("loops", w.DWORD),
        ("next", c.c_void_p), ("reserved", c.c_size_t),
    ]


def dante_device(winmm):
    caps = DeviceCaps()
    for device in range(winmm.waveInGetNumDevs()):
        if not winmm.waveInGetDevCapsW(device, c.byref(caps), c.sizeof(caps)) and DEVICE_LABEL in caps.name.casefold():
            return device
    return None


def input_available():
    return sys.platform == "win32" and dante_device(c.WinDLL("winmm")) is not None


def channel_packet(pcm, channel):
    if channel not in (0, 1):
        raise ValueError("Канал Dante должен быть левым или правым")
    # At the fixed 48:16 kHz ratio the field capture takes every third sample of the selected channel.
    if len(pcm) != CHUNK_BYTES:
        raise ValueError("Неполный пакет Dante Via.")
    samples = memoryview(pcm).cast("h")
    return samples[channel::CHANNELS * (DEVICE_RATE // SAMPLE_RATE)].tobytes()


def main(send, channel=0):
    winmm = c.WinDLL("winmm")
    kernel = c.WinDLL("kernel32", use_last_error=True)
    winmm.waveInGetDevCapsW.argtypes = (c.c_size_t, c.POINTER(DeviceCaps), w.UINT)
    winmm.waveInOpen.argtypes = (c.POINTER(w.HANDLE), w.UINT, c.POINTER(WaveFormat), c.c_size_t, c.c_size_t, w.DWORD)
    winmm.waveInGetErrorTextW.argtypes = (w.UINT, w.LPWSTR, w.UINT)
    for name in ("PrepareHeader", "AddBuffer", "UnprepareHeader"):
        getattr(winmm, f"waveIn{name}").argtypes = (w.HANDLE, c.POINTER(WaveHeader), w.UINT)
    for name in ("Start", "Reset", "Close"):
        getattr(winmm, f"waveIn{name}").argtypes = (w.HANDLE,)
    kernel.CreateEventW.argtypes = (c.c_void_p, w.BOOL, w.BOOL, w.LPCWSTR)
    kernel.CreateEventW.restype = w.HANDLE
    kernel.WaitForSingleObject.argtypes = (w.HANDLE, w.DWORD)
    kernel.WaitForSingleObject.restype = w.DWORD
    kernel.CloseHandle.argtypes = (w.HANDLE,)

    def check(result):
        if result:
            message = c.create_unicode_buffer(256)
            winmm.waveInGetErrorTextW(result, message, len(message))
            raise RuntimeError(f"Dante Via Receive (MME): {message.value or result}")

    device = dante_device(winmm)
    if device is None:
        raise RuntimeError("В Windows не найден вход Dante Via Receive (MME).")

    alignment = CHANNELS * SAMPLE_BYTES
    audio_format = WaveFormat(1, CHANNELS, DEVICE_RATE, DEVICE_RATE * alignment, alignment, SAMPLE_BYTES * 8, 0)
    event = kernel.CreateEventW(None, False, False, None)
    if not event:
        raise c.WinError(c.get_last_error())

    handle = w.HANDLE()
    buffers = [c.create_string_buffer(CHUNK_BYTES) for _ in range(4)]
    headers = []
    try:
        check(winmm.waveInOpen(c.byref(handle), device, c.byref(audio_format), event, 0, CALLBACK_EVENT))
        for buffer in buffers:
            header = WaveHeader(data=c.addressof(buffer), capacity=CHUNK_BYTES)
            check(winmm.waveInPrepareHeader(handle, c.byref(header), c.sizeof(header)))
            headers.append(header)
            check(winmm.waveInAddBuffer(handle, c.byref(header), c.sizeof(header)))
        check(winmm.waveInStart(handle))
        index = 0
        while True:
            header = headers[index]
            if not header.flags & HEADER_DONE:
                if kernel.WaitForSingleObject(event, 3000) != 0:
                    raise RuntimeError("Dante Via перестала передавать аудиопакеты в Windows.")
                continue
            if header.size != CHUNK_BYTES:
                raise RuntimeError("Dante Via вернула неполный аудиопакет.")
            pcm = c.string_at(header.data, header.size)
            check(winmm.waveInAddBuffer(handle, c.byref(header), c.sizeof(header)))
            index = (index + 1) % len(headers)
            send(channel_packet(pcm, channel))
    finally:
        if handle:
            winmm.waveInReset(handle)
            for header in headers:
                winmm.waveInUnprepareHeader(handle, c.byref(header), c.sizeof(header))
            winmm.waveInClose(handle)
        kernel.CloseHandle(event)


def run():
    try:
        port, token, *selection = sys.argv[1:]
        channel = int(selection[0]) if selection else 0
        with create_connection(("127.0.0.1", int(port)), timeout=6) as connection:
            connection.sendall(token.encode("ascii"))
            main(connection.sendall, channel)
    except (ConnectionError, KeyboardInterrupt):
        pass
    except (RuntimeError, OSError) as error:
        print(error, file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    run()
