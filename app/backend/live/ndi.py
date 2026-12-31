"""Нативный приёмник работает отдельно от сервера показа."""

import asyncio
import json
import sys
from contextlib import asynccontextmanager
from ipaddress import IPv4Address
from pathlib import Path


def extra_ip(value: str):
    if not value:
        return ""
    try:
        ip = IPv4Address(value)
        if ip.is_private and not (ip.is_multicast or ip.is_unspecified or ip.is_reserved):
            return str(ip)
    except ValueError:
        pass
    raise ValueError("Введите локальный IPv4-адрес источника NDI или оставьте поле пустым.")


@asynccontextmanager
async def worker(ip, name=""):
    proc = await asyncio.create_subprocess_exec(sys.executable, str(Path(__file__).with_name("ndi_worker.py")),
                                                extra_ip(ip), name, stdout=asyncio.subprocess.PIPE,
                                                stderr=asyncio.subprocess.DEVNULL,
                                                creationflags=0x08000000 if sys.platform == "win32" else 0)
    try:
        yield proc
    finally:
        if proc.returncode is None:
            try:
                proc.terminate()
            except ProcessLookupError:
                pass
        await proc.wait()


async def discover(ip):
    async with worker(ip) as process:
        result = await asyncio.wait_for(process.stdout.read(), 10)
        if not result:
            raise ValueError("NDI недоступен. Проверьте установку модуля и разрешения сети.")
        return json.loads(result)


async def receive(session, name, ip):
    if not name:
        raise ValueError("Выберите источник NDI.")
    await session.status("Поиск источника NDI")
    async with worker(ip, name) as process:
        try:
            while True:
                count = int.from_bytes(await process.stdout.readexactly(4), "big")
                if not 0 < count <= 1_500_000:
                    raise ValueError("Не удалось прочитать кадр NDI.")
                session.publish(await process.stdout.readexactly(count))
        except asyncio.IncompleteReadError:
            raise ValueError("Источник NDI не найден. Повторите поиск.") from None
