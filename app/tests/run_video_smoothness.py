"""Кадры ролика в настоящем окне выхода WebView2: частота, пропуски, перемотки и стык повтора."""
import argparse
import json
import os
import time
from contextlib import contextmanager
from pathlib import Path
from socket import socket
from subprocess import PIPE, Popen, run
from tempfile import TemporaryDirectory
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from playwright.sync_api import sync_playwright

from run_editor_browser import prepare, preview, send

PROBE = """() => {
    const log = window.probe = {frames:[], events:[], ticks:[]}
    const seen = new WeakSet()
    function follow(video) {
        seen.add(video)
        const id = video.className || 'main'
        for (const type of ['seeking','waiting','stalled','playing','pause'])
            video.addEventListener(type, () => log.events.push([performance.now(), id, type, video.currentTime]))
        function frame(now, data) {
            log.frames.push([now, id, data.mediaTime, data.presentedFrames, data.expectedDisplayTime])
            video.requestVideoFrameCallback(frame)
        }
        video.requestVideoFrameCallback(frame)
    }
    function scan() { for (const v of document.querySelectorAll('video')) if (!seen.has(v)) follow(v) }
    new MutationObserver(scan).observe(document, {childList:true, subtree:true})
    scan()
    log.quality = () => [...document.querySelectorAll('video:not(.cue-dissolve)')].map(v => {
        const q = v.getVideoPlaybackQuality()
        return [q.totalVideoFrames, q.droppedVideoFrames]
    })
    function tick(now) { log.ticks.push(now); requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
}"""


def rate(file):
    value = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate",
                 "-of", "csv=p=0", str(file)], check=True, capture_output=True, text=True).stdout.strip().strip(",")
    top, bottom = value.split("/")
    return int(top) / int(bottom)


def upload(url, file):
    """Большой ролик уходит потоком: тестовый клиент держит файл в памяти целиком."""
    address = f"{url.rstrip('/')}/api/media?{urlencode(dict(filename=file.name, scope='visual'))}"
    with file.open("rb") as data, urlopen(Request(address, data=data, method="POST", headers={
            "Content-Length": str(file.stat().st_size), "Content-Type": "application/octet-stream"})) as answer:
        return json.load(answer)["id"]


def summary(log, fps):
    """Пропуск считается по времени исходника, пауза по времени показа.

    Страница может опоздать с вызовом, хотя кадр уже на экране. Поэтому отдельно сверяется счётчик показанных кадров.
    """
    frames = [f for f in log["frames"]]
    gaps = [(b[0] - a[0], b[2] - a[2], a[0]) for a, b in zip(frames, frames[1:])]
    lost = sum(max(0, round(step * fps) - 1) for _, step, _ in gaps if step > 0)
    begin = frames[0][0] if frames else 0
    missed = []
    for a, b in zip(frames, frames[1:]):
        gone = round((b[2] - a[2]) * fps) - (b[3] - a[3])
        if a[1] == b[1] and b[2] > a[2] and gone > 0:
            missed.append((round((b[0] - begin) / 1000, 2), gone))
    long = [round(gap) for gap, _, _ in gaps if gap > 2.2 * 1000 / fps]
    ticks = [b - a for a, b in zip(log["ticks"], log["ticks"][1:])]
    seconds = (frames[-1][0] - frames[0][0]) / 1000 if frames else 0
    count = {}
    for _, _, kind, _ in log["events"]:
        count[kind] = count.get(kind, 0) + 1
    return dict(fps=round((len(frames) - 1) / seconds, 1) if seconds else 0, source=round(fps, 2), lost=lost,
                unseen=sum(gone for _, gone in missed), missed=missed[:12], quality=log.get("total", []),
                long=long, seeks=count.get("seeking", 0), waiting=count.get("waiting", 0),
                screen=round(1000 / (sorted(ticks)[len(ticks) // 2]), 1) if ticks else 0,
                first=[(round(e[0] - log["events"][0][0]), e[2], round(e[3], 2)) for e in log["events"][:9]])


@contextmanager
def output(executable, url, place, console, extra=""):
    with TemporaryDirectory(ignore_cleanup_errors=True) as profile, socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
        probe.close()
        if console:
            os.environ["EFIR_VIDEO_CONSOLE"] = "1"
        process = Popen([str(executable), url], stdin=PIPE, stdout=PIPE, text=True, env=dict(
            os.environ, EFIR_VIDEO_CHECK=place, WEBVIEW2_USER_DATA_FOLDER=profile,
            WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=f"--remote-debugging-port={port} --mute-audio {extra}"))
        try:
            assert process.stdout.readline().strip() == "ready"
            yield f"http://127.0.0.1:{port}"
        finally:
            process.stdin.close()
            process.wait(timeout=15)


def connect(pw, endpoint, attempts=40):
    for attempt in range(attempts):
        try:
            browser = pw.chromium.connect_over_cdp(endpoint)
            pages = [p for c in browser.contexts for p in c.pages if "/display/" in p.url]
            if pages:
                return pages[0]
            browser.close()
        except Exception:
            if attempt == attempts - 1:
                raise
        time.sleep(.25)
    raise TimeoutError("Окно выхода не открылось")


def measure(page, api, identifier, fps, seconds, name, **options):
    send(api, "background", targets="program", asset_id=None)
    page.wait_for_timeout(700)
    page.evaluate(PROBE)
    send(api, "background", targets="program", asset_id=identifier, **options)
    page.wait_for_timeout(seconds * 1000)
    result = summary(page.evaluate("({...probe, total:probe.quality(), quality:undefined})"), fps)
    print(json.dumps(dict(name=name, **result), ensure_ascii=False), flush=True)
    allowed = max(2, fps * seconds * .02)
    if result["fps"] < fps * .95 or result["lost"] > allowed or result["seeks"] > 1:
        return [f"{name}: {result['fps']} к/с из {result['source']}, потеряно {result['lost']}, перемоток {result['seeks']}"]
    return []


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--native", type=Path, required=True, help="Каталог для сборки проверки")
    parser.add_argument("--clips", type=Path, nargs="+", required=True)
    parser.add_argument("--place", default="40,40,1280,720", help="Место окна: слева, сверху, ширина, высота")
    parser.add_argument("--seconds", type=int, default=9)
    parser.add_argument("--repeat", type=int, default=1, help="Сколько раз подряд запустить каждый ролик")
    parser.add_argument("--blur", action="store_true", help="Проверить и показ с размытыми полями")
    parser.add_argument("--slow", type=int, default=1, help="Во сколько раз замедлить страницу выхода")
    parser.add_argument("--software", action="store_true", help="Декодировать без видеокарты")
    parser.add_argument("--console", action="store_true", help="Открыть рядом пульт с монитором")
    args = parser.parse_args()
    project = Path(__file__).resolve().parent / "windows"
    run(["dotnet", "build", str(project), "-c", "Release", "-v", "quiet", "-o", str(args.native.resolve())], check=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        api = pw.request.new_context(base_url=url)
        prepare(api)
        send(api, "clear_slide", targets="program")
        clips = [(p, upload(url, p), rate(p)) for p in args.clips]
        with output(args.native.resolve() / "OutputCheck.exe", url, args.place, args.console,
                    "--disable-accelerated-video-decode" if args.software else "") as endpoint:
            page = connect(pw, endpoint)
            page.wait_for_timeout(1200)
            if args.slow > 1:
                page.context.new_cdp_session(page).send("Emulation.setCPUThrottlingRate", {"rate": args.slow})
            failed = []
            for path, identifier, fps in clips * args.repeat:
                failed += measure(page, api, identifier, fps, args.seconds, path.name, clip=False, fit="cover")
                if args.blur:
                    failed += measure(page, api, identifier, fps, args.seconds, path.name + " · размытие", clip=False, fit="blur")
    assert not failed, "Ролик идёт неровно. " + "; ".join(failed)
