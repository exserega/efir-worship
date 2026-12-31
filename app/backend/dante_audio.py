"""Start an independent Windows audio process discoverable by Dante Via."""

import asyncio
from contextlib import asynccontextmanager, suppress
from pathlib import Path
import secrets
import subprocess
import sys


def powershell_string(value):
    return "'" + value.replace("'", "''") + "'"


def named_capture(app: Path):
    return app.parent / ".local" / "dante" / "Efir.Audio" / "Efir.Audio.exe"


async def launch_capture(app: Path, port: int, token: str, named: bool, channel: int):
    # Via associates child audio sessions with their parent application. An
    # independent command host lets it expose the Python endpoint separately.
    if channel not in (0, 1):
        raise ValueError("Неизвестный канал входа")
    executable = named_capture(app) if named else Path(sys.executable)
    if not executable.is_file():
        raise OSError("Отсутствует процесс захвата Dante")
    args = "" if named else " -B -m asr.dante_capture"
    command = f'cmd.exe /d /s /c ""{executable}"{args} {port} {token} {channel} > NUL 2>&1"'
    script = (
        "$ErrorActionPreference = 'Stop'\n"
        "$startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ShowWindow=[uint16]0}\n"
        "$result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{"
        f"CommandLine={powershell_string(command)}; CurrentDirectory={powershell_string(str(app))}; "
        "ProcessStartupInformation=$startup}\n"
        "if ($result.ReturnValue -ne 0) { throw ('Dante audio process: ' + $result.ReturnValue) }"
    )
    runner = await asyncio.create_subprocess_exec(
        "powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script,
        stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE,
        creationflags=subprocess.CREATE_NO_WINDOW,
    )
    try:
        _, stderr = await asyncio.wait_for(runner.communicate(), timeout=8)
    finally:
        if runner.returncode is None:
            with suppress(ProcessLookupError):
                runner.kill()
            await runner.communicate()
    if runner.returncode:
        raise OSError(stderr.decode(errors="replace").strip() or "Could not start Dante capture.")


@asynccontextmanager
async def open_dante_audio(app: Path, *, named=False, channel=0):
    token = secrets.token_hex(24)
    connection = asyncio.get_running_loop().create_future()

    async def accept(reader, writer):
        try:
            received = await asyncio.wait_for(reader.readexactly(len(token)), timeout=2)
            if secrets.compare_digest(received, token.encode("ascii")) and not connection.done():
                connection.set_result((reader, writer))
                return
        except (TimeoutError, asyncio.IncompleteReadError, OSError):
            pass
        writer.close()
        with suppress(OSError):
            await writer.wait_closed()

    server = await asyncio.start_server(accept, "127.0.0.1", 0)
    try:
        await launch_capture(app, server.sockets[0].getsockname()[1], token, named, channel)
        reader, _ = await asyncio.wait_for(asyncio.shield(connection), timeout=10)
        server.close()
        yield reader
    finally:
        server.close()
        if connection.done():
            _, writer = connection.result()
            writer.close()
            with suppress(OSError):
                await writer.wait_closed()
        else:
            connection.cancel()
        await server.wait_closed()
