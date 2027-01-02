# Contributing to Efir

Use the [setup guide](docs/setup.md) and reproduce the problem on the sample service. A useful report gives the Windows version, resolution, scaling, browser or desktop host, exact steps and what the operator and audience each saw. Write in English or Russian. Use invented examples. Never attach a church database, recorded speech or private configuration.

## Where to start

- `app/backend` stores the service in SQLite and decides what reaches each output.
- `app/frontend/src/presentation` contains the desk, editor and song following logic.
- `app/scripture` interprets written and spoken English and Russian references.
- `app/translations` contains the edition catalog and [English data verification tool](docs/setup.md#english-bible-data).
- `app/asr` and `app/semantic` are optional local speech and search adapters.
- `app/desktop` hosts the desk and display windows on Windows.
- `app/tests` contains unit and headless browser scenarios. Some hardware tests need a separate installation.

Contributions to Efir's code use the project's [GPL-3.0-only license](LICENSE). Only submit material you have the right to contribute. Keep each pull request focused. For changes to the desk, explain what happens to the live frame during edits, manual overrides and lost connections. Test on a separate database with no live outputs attached.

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

Keep raw screenshots out of commits. Review any proposed documentation image for identifying information before adding it.

## Check the English interface

Run `uv run --locked python tests/run_english_interface.py` from `app` after building the desk. It needs Chrome and uses a temporary demonstration library. It checks language switching, settings, speech selection, verse themes, Bible search and program state.

Wrap interface labels in `uiText("…")` and add the English copy to `app/frontend/src/i18n/en.ts`. Keep command IDs, saved keys, template tokens and user content independent of the interface language.

## Measure speech recognition

[Set up speech](docs/setup.md#speech-recognition) first. Phrases from sermons live in `app/tests/fixtures/spoken-*.txt` with the verse that each of them must give. `test_spoken_references.py` runs them through the parsers without any sound. To hear what the real models make of them, let a voice of Windows read the same list and measure the result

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
