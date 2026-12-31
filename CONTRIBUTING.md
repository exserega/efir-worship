# Contributing to Efir

Use the [setup guide](docs/setup.md) and reproduce the problem on the sample service. A useful report gives the Windows version, resolution, scaling, browser or desktop host, exact steps and what the operator and audience each saw. Write in English or Russian. Use invented examples. Never attach a church database, recorded speech or private configuration.

## Where to start

- `app/backend` stores the service in SQLite and decides what reaches each output.
- `app/frontend/src/presentation` contains the desk, editor and song following logic.
- `app/scripture` interprets Russian references and quotation fragments.
- `app/asr` and `app/semantic` are optional local speech and search adapters.
- `app/desktop` hosts the desk and display windows on Windows.
- `app/tests` contains unit and headless browser scenarios. Some hardware tests need a separate installation.

Keep each pull request focused. For changes to the desk, explain what happens to the live frame during edits, manual overrides and lost connections. Test on a separate database with no live outputs attached.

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
