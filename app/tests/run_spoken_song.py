"""Song following through the real offline worker in English or Russian, using spoken test data."""
import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import wave

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import prepare, preview, send

# Plain diagnostic sentences. The slide and what the recognizer writes intentionally differ:
# contractions in English, digits instead of number words in Russian.
LINES = {
    "en": [
        ("We’re walking down the quiet railway platform", "We are walking down the quiet railway platform"),
        ("I'll meet you near the old station tomorrow", "I will meet you near the old station tomorrow"),
        ("They’ve opened all the windows in the morning", "They have opened all the windows in the morning"),
        ("The people waited for the final signal", ""),
    ],
    "ru": [
        ("За лето мы прошли пешком десять тысяч шагов", "За лето мы прошли пешком десять тысяч шагов"),
        ("На старом мосту зажгли семь фонарей", "На старом мосту зажгли семь фонарей"),
        ("Утром ветер стих, и дети вышли к морю", "Утром ветер стих, и дети вышли к морю"),
        ("Все ждали последнего сигнала", ""),
    ],
}
VOICES = {"en": "Microsoft Zira Desktop", "ru": "Microsoft Irina Desktop"}
ORDER = [("v1", 0), ("c1", 1), ("c2", 1), ("v2", 2), ("end", 3)]


def microphone(folder, language):
    # Generate once per sentence, then replay the identical chorus twice.
    script = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $speaker.SelectVoice('VOICE')
    $speaker.Rate = -1
    $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,
        [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
    $index = 0
    foreach ($line in ([Console]::In.ReadToEnd() | ConvertFrom-Json)) {
        $speaker.SetOutputToWaveFile((Join-Path (Get-Location) "$index.wav"), $format)
        $speaker.Speak($line)
        $speaker.SetOutputToNull()
        $index++
    }
} finally { $speaker.Dispose() }
"""
    subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                    script.replace("VOICE", VOICES[language])],
                   cwd=folder, input=json.dumps([spoken for _, spoken in LINES[language] if spoken]), text=True, check=True)
    audio = folder / "microphone.wav"
    with wave.open(str(audio), "wb") as out:
        out.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        out.writeframes(bytes(32000 * 5))
        for _, number in ORDER[:-1]:
            with wave.open(str(folder / f"{number}.wav"), "rb") as source:
                assert source.getparams()[:3] == (1, 2, 16000)
                out.writeframes(source.readframes(source.getnframes()))
            out.writeframes(bytes(32000 * 2))
        out.writeframes(bytes(32000 * 6))
    return audio


def exercise(page, language):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    prepare(page.request)
    state = send(page.request, "library", operation=dict(kind="create_presentation",
                                                         title="Speech check", add_to_plan=True))
    slides = [dict(id=key, section="Chorus" if number == 1 else "Verse", kind="song",
                   title="Speech check", text=LINES[language][number][0]) for key, number in ORDER]
    send(page.request, "save_deck", presentation_id=state["library"]["presentation_id"],
         before=state["plan"], slides=slides)

    page.goto("/?lang=en")
    page.locator("button[aria-controls='output-songs']").click()
    page.locator("#deck-slide-v1").click()
    desk = page.locator("#output-songs")
    desk.locator(".song-transport select").select_option("songs")
    options = desk.locator(".song-transport button[aria-expanded]")
    options.click()
    desk.get_by_label("Spoken language").select_option(language)
    desk.get_by_label("Source").select_option("browser")
    options.click()
    desk.locator(".song-power").click()
    expect(desk.locator(".song-signal")).to_contain_text("Listening", timeout=15000)
    desk.get_by_role("switch", name="Follow the singer").check()

    seen = []
    for _ in range(140):
        program = page.request.get("/api/state").json()["program"]
        assert not program.get("overlay")
        if not seen or program["base_id"] != seen[-1]:
            seen.append(program["base_id"])
        if seen[-1] == ORDER[-1][0]:
            break
        page.wait_for_timeout(220)
    desk.locator(".song-power").click()
    expect(desk.locator(".song-power")).to_have_text("Turn on", timeout=12000)
    assert not errors, errors
    assert seen == [key for key, _ in ORDER], seen
    print(f"PASS: spoken lines ({language}), a repeated chorus and the program order", seen)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=Path(__file__).resolve().parents[1] / "frontend/dist")
    parser.add_argument("--language", choices=LINES, default="en")
    args = parser.parse_args()
    with TemporaryDirectory() as root, preview(args.dist.resolve()) as url, sync_playwright() as pw:
        audio = microphone(Path(root), args.language)
        browser = pw.chromium.launch(channel="chrome", args=[
            "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
            f"--use-file-for-fake-audio-capture={audio}%noloop", "--mute-audio",
        ])
        try:
            exercise(browser.new_page(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce"),
                     args.language)
        finally:
            browser.close()
