# Contributing to Efir

Efir needs operators, musicians and translators as much as programmers. English and Russian are both fine, here and in every issue.

## Help without code

- **Try it at a rehearsal and [tell us how it went](https://github.com/exserega/efir-worship/issues/new/choose).** Nobody has measured speech recognition in a real hall yet. How the sound reaches the computer and what the room is like matter most.
- **Report a verse that Efir misheard.** Copy the line under **Listening** and add what was said. Each such line becomes a test.
- **Correct the English of the desk.** The Russian text came first, and a native speaker will notice what we did not.
- **Describe a problem so that it can be repeated.** The Windows version, the screens and their scaling, the last steps, and what the operator and the room each saw.

Use invented songs and names in reports. Never attach a church library, recorded speech or private settings.

## More languages

**Speech.** A new language needs a model that [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) can run on an ordinary processor, and the names of the Bible books and numbers as people say them in `app/scripture`. It also needs a list of ways to name a verse, each with the verse that it must give, like `app/tests/fixtures/spoken-en.txt`. The list takes no programming, and a native speaker is its best author.

**Interface.** The desk is written in Russian and translated by `app/frontend/src/i18n/en.ts`. A third language needs one more such file, a change in `i18n.ts` and the Windows menus in `app/desktop/DesktopLanguage.cs`. Open an issue first, so that we agree on the details before you translate.

## Where things are

- `app/backend` stores the service in SQLite and decides what reaches each output.
- `app/frontend/src/presentation` contains the desk, the editor and song following. `app/frontend/src/scripture` shows and prepares verses.
- `app/scripture` interprets written and spoken English and Russian references.
- `app/asr` turns sound into text on this computer.
- `app/translations` contains the Bible editions and the [English data verification tool](docs/setup.md#english-bible-data).
- `app/semantic` is the optional search by meaning for Russian texts.
- `app/desktop` is the Windows program with the desk and the display windows.
- `app/tests` contains unit tests and browser scenarios. Some hardware tests need a separate installation.
- `packaging` builds the setup program and the portable copy and tries them on a clean machine.

[AGENTS.md](AGENTS.md) lists what must stay true in every change. It is short and meant for people as well as for coding agents.

Contributions to the code of Efir use the project's [GPL-3.0-only license](LICENSE). Only submit material you have the right to contribute. Keep each pull request focused. For changes to the desk, explain what happens to the live slide during edits, manual overrides and lost connections. Test on a separate library with no live outputs attached.

## Checks

After the first build, from the repository root in PowerShell run

```powershell
.\Start-Efir.ps1 -Check
cd app
uv run --locked python -m unittest discover -s tests
$tests = Get-ChildItem tests/*.mjs -Exclude benchmark_singing.mjs | ForEach-Object FullName
node --experimental-strip-types --test @tests
```

For a voice-following change install Chrome and run this from `app`. It uses synthetic speech events and an isolated browser session.

```powershell
uv run --locked python tests/run_voice_show.py --dist frontend/dist --shots ../.local/voice-check
```

Most other `tests/run_*.py` scenarios take the same arguments. Choose the one for the area you changed. Keep their screenshots out of commits, and look for names and addresses in any picture that you add to the documentation.

## Check the English interface

Run `uv run --locked python tests/run_english_interface.py` from `app` after building the desk. It needs Chrome and uses a temporary demonstration library. It checks language switching, settings, speech selection, verse themes, Bible search and program state.

Wrap interface labels in `uiText("…")` and add the English copy to `app/frontend/src/i18n/en.ts`. Keep command IDs, saved keys, template tokens and user content independent of the interface language.

## Measure speech recognition

[Set up speech](docs/setup.md#speech-recognition) first. Test phrases live in `app/tests/fixtures/spoken-*.txt` with the verse that each of them must give. `test_spoken_references.py` runs them through the parsers without any sound. To hear what the real models make of them, let a voice of Windows read the same list and measure the result

```powershell
.\app\asr\new-prompts.ps1 -Language en -Out .local\prompts-en
cd app
uv run --locked --extra speech python -m asr.benchmark --language en --manifest ../.local/prompts-en/manifest.json --out ../.local/score-en.json
```

The sound goes through the same packets and pauses as the microphone of the desk. The report counts verses that would appear by themselves, verses offered to the operator, missed ones and wrong ones. `-Language ru` needs a Russian voice of Windows. `-Rate 3` speaks faster. A folder with your own mono WAV files at 16 kHz works too.

When a model writes a name in an unexpected way, add the phrase to `app/tests/fixtures/heard-*.txt` and teach the parser. A synthetic voice checks the parser and the sound path. It does not predict accuracy for live preaching, accents, a large hall or singing.

## Check speech in the desk

Build the desk. Use Chrome and the Microsoft Zira Desktop voice on Windows, then run from `app`

```powershell
uv run --locked --extra speech python tests/run_spoken_song.py
uv run --locked --extra speech python tests/run_english_voice.py C:\path\to\john.wav
```

The first check synthesizes short lines, feeds them through the test microphone of Chrome and expects the slides in the right order, including a repeated chorus. Add `--language ru` if Windows has a Russian voice. The second one takes a short mono PCM16 WAV at 16 kHz that says “John chapter three verse sixteen” and expects John 3:16 as a suggestion, an unchanged program and a successful switch to Russian. Neither uses your microphone or library.

For singing, the six test recordings in [Hebrish Singing Sentences](https://huggingface.co/datasets/Hebrish/Singing-Sentences/tree/a531b5040f1fea895085cd995d0971bc33811206) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) were resampled to mono 16 kHz for local testing. They cover one singer. No recordings are bundled. Test the intended mix and room before relying on automatic transitions.
