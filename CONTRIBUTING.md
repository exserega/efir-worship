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

## Check English song following

After building the desk and [installing English speech](docs/setup.md#english-speech), run `uv run --locked python tests/run_english_song.py` from `app` on Windows with Chrome and the Microsoft Zira Desktop voice installed. The test synthesizes short spoken lines in a temporary directory, feeds a WAV to the real worker via Chrome and checks the program slide sequence including a repeated chorus. The test does not use your microphone or library.

The automated speech test checks integration. For a separate singing check, the six test recordings in [Hebrish Singing Sentences](https://huggingface.co/datasets/Hebrish/Singing-Sentences/tree/a531b5040f1fea895085cd995d0971bc33811206) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) were resampled to mono 16 kHz for local testing. They cover one singer. No recordings are bundled. Test the intended mix and room before relying on automatic transitions.

## Check English speech with a WAV file

Build the desk and [install English speech](docs/setup.md#english-speech). Use Chrome and a short mono PCM16 WAV at 16 kHz saying “John chapter three verse sixteen”. Use a test recording you can share or synthesize it locally. From the root run

```powershell
cd app
uv run --locked python tests/run_english_voice.py C:\path\to\john.wav
```

Chrome reads the file through its test microphone. This exercises the audio worklet, WebSocket, English worker and real bundled texts in a temporary library. The check expects three English results, no change to the program and a successful switch back to Russian. No worship recording or model weights are committed. The regular unit suite checks both parsers without downloading models.

## Reproduce the Russian speech check

With the optional speech setup completed, use PowerShell 7 on Windows with the Microsoft Irina Desktop voice installed. Run from the repository root. The fixture contains eleven invented test prompts. It does not record the microphone.

```powershell
$run = Join-Path (Resolve-Path .local) ([guid]::NewGuid().ToString('N'))
.\app\asr\new-pilot-audio.ps1 -OutDir $run -CorpusPath app/tests/fixtures/spoken-address-audio.json
cd app
& ../.local/asr/venv/Scripts/python.exe -m asr.benchmark --manifest "$run/manifest.json" --model-dir ../.local/models/gigaam --out "$run/score.json"
```

In the initial Windows CPU run, all seven explicit references and all four negative cases matched their expected results. This small synthetic test checks the audio pipeline and reference parser. It does not measure performance on live sermons or music.
