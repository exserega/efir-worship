# Installation and optional features

## Manual build

Run from the repository root on Windows x64 with uv and Node.js 22.22+ on PATH. The following works without changing the system execution policy.

```powershell
cd app
uv sync --locked --python 3.12 --all-extras
cd frontend
npm.cmd ci
npm.cmd run build
cd ..
.\.venv\Scripts\python.exe tests\smoke_public.py
.\.venv\Scripts\python.exe -m backend.supervisor --host 127.0.0.1 --port 8772
```

`--all-extras` adds English speech, NDI input and the Firestore catalog adapter. Leave it out for a smaller installation. Name a single group with `--extra speech`, `--extra ndi` or `--extra firestore`.

Wait for startup, then open [the operator desk](http://127.0.0.1:8772/). Keep the service bound to loopback. Use a separate port and `EFIR_DB_PATH` for a second instance. Stop the service before copying the complete `app/.data` folder, including media, to a private backup. A new installation starts with an example playlist. Keep an existing database outside source archives when upgrading.

## English Bible data

Startup imports missing editions from the bundled files and indexes the text with SQLite FTS5. An existing edition with the same name stays intact. No separate download is needed to search by address or phrase. Different editions may omit different verses. Check both texts before projecting a parallel passage.

To verify the bundled data, save the three original ZIPs linked in [NOTICE](../NOTICE.md#included-bible-editions) to a separate folder. Keep their original filenames. From the project root run

```powershell
cd app
uv run --locked python -m translations.build_english C:\path\to\archives --check
```

The converter checks the SHA-256 of each uncompressed VPL file against [the catalog](../app/translations/catalog.json), validates the book order and addresses, then compares the JSON with the bundled edition. Omit `--check` to regenerate the three compressed files. If eBible updates an archive, review the text changes, rights and counts before changing the pinned digest.

## Windows host

The browser desk is sufficient for a first rehearsal. For managed display windows, install .NET 10 SDK and Microsoft Edge WebView2 Runtime. Start the server, then run these commands from the repository root in another terminal.

```powershell
dotnet restore app/desktop/Efir.Desktop.csproj --locked-mode
dotnet run --no-restore --project app/desktop/Efir.Desktop.csproj -c Release -- http://127.0.0.1:8772/ --rehearsal
```

Rehearsal mode avoids reusing saved output placements. Check the audience and stage screens before omitting `--rehearsal`. The desk can also feed OBS via a Browser Source at `http://127.0.0.1:8772/display/obs`. Use `/display/scripture` for the independent Scripture overlay. To use the ProPresenter bridge, enable its local network API, configure its port in the assistant and create a message named **Эфир — Писание** with **Scripture** and **Reference** tokens.

## Interface language

The first start follows the language of Windows. Russian, Belarusian, Kazakh, Kyrgyz, Tajik and Uzbek systems open the desk in Russian, all others in English. To change it, press **Ctrl+,** and choose **General → Language** (**Общее → Язык приложения** in Russian). Save edits and stop the microphone before confirming the reload. The separate Scripture assistant also has a language button.

Each browser profile remembers its choice. Reload other open windows to pick it up. For a one-time preview use `/?lang=en` or `/?lang=ru` on the local server. Changing the interface preserves slide text, songs, imported content and plan names. The sample service is written once, in the language of the first start. On a fresh English desk the Bible opens with BSB if installed. You can select another edition or a different speech language independently.

## English speech

English speech runs on the CPU. The Windows release already includes it. When you work from source, run this once from the repository root on Windows x64 with uv and internet access

```powershell
.\app\asr\setup-english.ps1
```

The script adds the recognizer to the desk environment. It downloads about 73 MB of [Zipformer model files](https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-2023-06-26/tree/672fbf1b30579d6585301139bb363f42a0ad4a24), checks their SHA-256 digests and keeps them in `.local/models/zipformer-en`. Run it again to repair a missing file. Recognition and Scripture lookup then run locally. Neither a cloud account nor a GPU is required.

1. Stop the microphone. Open **Spoken verses → Speech recognition settings → Spoken language → English · Zipformer**. In the separate Scripture assistant, expand **Audio input**. The choice is saved in this browser. Until you make one, speech follows the language of the interface.
2. Use the Scripture or automatic listening mode. Start the microphone and wait for **Listening EN** on the desk. Choose an English Bible under **Search in**, or leave the filter on all translations.
3. Say “John chapter three verse sixteen” and pause briefly. Try “First Corinthians thirteen verses four through seven” or “Romans eight twenty eight”. Efir looks up existing verses in the selected editions. It can also suggest a passage from a quotation such as “For God so loved the world”.
4. With a verse on screen, try “next verse”, “previous verse” or “verse seventeen”. Review the suggestion before sending it to the audience.

With **Auto-show spoken references** enabled, a single clear reference can go straight to the audience. [See John 3:16 on screen](scripture-live.png).

Only one language runs at a time on the shared microphone. The Bible edition determines verse numbering. Keep automatic display off during rehearsal. If the operator enables it, only a single explicit address with available text is eligible. Quotes, split references and uncertain readings require review. Check real microphones, speaker accents, room noise and timing before a service.

See the [audio test](../CONTRIBUTING.md#check-english-speech-with-a-wav-file) to exercise the microphone path without a live input.

## Following English songs

1. [Install English speech](#english-speech) once. Open a presentation with song slides in performance order. If you sing the chorus twice, include both occurrences. The desk searches visible lyrics, including a second text track.
2. Open **Follow vocals** and stop the microphone. In **Song recognition settings** choose **Spoken language → English · Zipformer** and the audio source. Select **Songs** to listen for lyrics only, or **Auto** to include Scripture. The selected language applies to both.
3. Start the microphone with **Follow the singer** off. Check the suggested slide and the transcript. Use a clean vocal feed if possible. Test the actual singers and backing music in rehearsal.
4. Put the first song slide on screen, then turn on **Follow the singer**. An exact ending can bring up the next slide. If an ending is missed, the next line can catch up. Selecting a slide manually pauses automatic following.

The matcher understands common contractions such as “we’re” and “we are”, sustained vowels, and some words split across beats. It leaves the original lyrics unchanged. Short phrases, approximate endings and conflicting matches do not authorize a transition. A missed final line may require a manual advance. The English model is a speech recognizer. Music, harmony and strong reverberation can reduce accuracy.

## Russian speech

Optional. Install Git and uv. Review the [GigaAM project](https://github.com/salute-developers/GigaAM) and the [pinned dependencies](../app/asr/pilot-win-cpu.txt). From the root with internet access run

```powershell
.\app\asr\setup-pilot.ps1
```

The script creates a separate Python 3.12 environment under `.local/asr` and verifies downloaded model files under `.local/models/gigaam` against pinned checksums. Allow several GB of free space. Restart Efir, choose an input and enable the microphone in **Стих по речи**. The browser requests permission. The desktop host can remember microphone settings. Check listening status before a service. Use **По вокалу** with local songs. Test actual singing before enabling automatic transitions. English text search works independently of the Russian recognizer.

## Semantic search

Optional CPU setup, separate from the built-in SQLite text index. Run on Windows x64 after first startup with the server stopped, from the root. Back up the library first. Rebuild the index whenever editions change.

```powershell
cd app
uv venv --python 3.12 ../.local/semantic-cpu
$env:EFIR_SEMANTIC_PYTHON = (Resolve-Path ../.local/semantic-cpu/Scripts/python.exe).Path
uv pip sync --python $env:EFIR_SEMANTIC_PYTHON pilot/semantic/requirements.lock
& $env:EFIR_SEMANTIC_PYTHON -m semantic.weights --model USER2-small --download
& $env:EFIR_SEMANTIC_PYTHON -m semantic.index --db .data/efir.sqlite3 --model USER2-small --out ../.local/models/USER2-small/index
cd ..
.\Start-Efir.ps1
```

Set the same environment variable in future shells. This optional workflow depends on external model availability and may take time on a CPU. The release smoke test covers the built-in search only.

## What stays separate

The Agape catalog adapter is optional. Leave it unconfigured for local use. Optional camera pairing and network sources require their own permissions. Only enable them on a trusted network. Third-party integrations are independent of this project.
