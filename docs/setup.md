# Setup guide

[Install](#install-on-windows) · [Updates and backups](#updates-backups-and-removal) · [Screens](#screens) · [OBS](#obs) · [Speech](#speech-recognition) · [Following a song](#following-a-song) · [Run from source](#run-from-source)

## Install on Windows

1. Download [Efir-Worship-Setup.exe](https://github.com/exserega/efir-worship/releases/latest/download/Efir-Worship-Setup.exe) and run it. It installs for your Windows user and does not ask for an administrator.
2. Start **Efir Worship** from the Start menu. The first start prepares the Bible search and can take half a minute, later ones a few seconds.
3. The desk opens with a sample service and all screens off. Closing the desk also stops its local server.

Efir needs 64-bit Windows 10 (version 1809 or newer) or Windows 11 and about 1 GB of free disk space. It draws its windows with Microsoft Edge WebView2, which is part of Windows 11 and of an up-to-date Windows 10. If it is missing, the setup program gets it from Microsoft.

### “Windows protected your PC”

Efir has no paid signing certificate yet, so Windows warns about every new version. Choose **More info**, then **Run anyway**. To be sure that the file is ours, compare its checksum with `SHA256SUMS.txt` on the [release page](https://github.com/exserega/efir-worship/releases/latest)

```powershell
Get-FileHash .\Efir-Worship-Setup.exe
```

With [GitHub CLI](https://cli.github.com) you can also check that GitHub built the file from this source code

```powershell
gh attestation verify .\Efir-Worship-Setup.exe -R exserega/efir-worship
```

### Portable copy

Unpack [Efir-Worship-Portable.zip](https://github.com/exserega/efir-worship/releases/latest/download/Efir-Worship-Portable.zip) into a folder where you may write, such as a USB drive, and start `EfirWorship.exe`. The library then lives in the `data` folder next to the program. To update, unpack the new version into a new folder and move `data` there.

### Updates, backups and removal

- **Update.** **Help → Check for updates** opens the page of the latest release. Close Efir and run the new setup program. Songs, plans and settings stay. Efir saves a copy of the library before it changes its format.
- **Where the library is.** In `%LOCALAPPDATA%\Efir Worship`. Paste this address into Explorer. Songs and plans are in the database, pictures, video and music in the media folder next to it.
- **Backups.** Efir copies the database at start if the last copy is older than 12 hours and keeps the seven newest. Press **Settings → General → Back up** before an important service. The copies do not include media. For a complete backup close Efir and copy the whole folder.
- **Removal.** Use **Settings → Apps** in Windows. The library stays in its folder until you delete it.
- **Something went wrong.** The log is `logs\server.log` in the same folder. Attach the lines around the error to your [report](https://github.com/exserega/efir-worship/issues/new/choose) and remove anything private.

## Screens

Connect the projector and the stage monitor before the service and choose **Extend these displays** in Windows. In Efir open **Settings → Screens**, click a monitor on the map and choose what it shows. The choice is remembered for every set of monitors. Choose the shape of the audience screen there too, such as 16:9, 4:3 or a wide LED wall. Previews and themes follow it.

In a browser, switching on the audience or the stage opens its window. Drag it to the projector and press F11. The same pages have fixed addresses

| Address | What it shows |
| --- | --- |
| `http://127.0.0.1:8772/display/audience` | The audience screen |
| `http://127.0.0.1:8772/display/stage` | The stage monitor |
| `http://127.0.0.1:8772/display/obs` | Lyrics and verses for OBS, transparent background |
| `http://127.0.0.1:8772/display/scripture` | Verses only, controlled separately |

### OBS

Add a **Browser** source in OBS with the address `http://127.0.0.1:8772/display/obs`, width 1920 and height 1080. Turn on **OBS** at the top right of the desk. The words appear over your camera, because the background of the hall stays out of the stream. To send it there as well, turn on **Settings → Screens → Background in OBS**. Use `/display/scripture` if you only want verses over the picture.

### ProPresenter

Efir can listen for verses and send them to ProPresenter on the same computer. In ProPresenter turn on the network API and create a message named **Эфир — Писание** with the text tokens **Scripture** and **Reference**. Enter the port in **Settings → Network**, then open the [Scripture assistant](http://127.0.0.1:8772/scripture/assistant). Efir changes only this message.

## Interface language

Efir starts in the language of Windows. Russian, Belarusian, Kazakh, Kyrgyz, Tajik and Uzbek systems open the desk in Russian, all others in English. To change it, press **Ctrl+,** and choose **General → Language** (**Общее → Язык приложения** in Russian). Save edits and stop the microphone before you confirm the reload.

The interface, the spoken language and the Bible edition are three separate choices. Slides, songs and plan names are never translated.

## Speech recognition

Efir recognizes English and Russian on the processor of your computer. It needs neither a cloud account nor a graphics card, and the sound stays on the computer. The Windows release includes both languages.

1. Take the sound from the mixer if you can: a cable into the line or USB input, or Dante. A laptop microphone in the hall hears more echo than speech.
2. Open **Spoken verses → Speech recognition settings** and choose the **Spoken language** and the input. Until you do, speech follows the language of the interface.
3. Start the microphone and wait for **Listening**. Choose a Bible under **Search in**, or leave the filter on all translations.
4. Name a verse and pause briefly. In English try “John chapter three verse sixteen”, “First Corinthians thirteen verses four through seven” or “Romans eight twenty eight”. In Russian try «Евангелие от Иоанна, третья глава, шестнадцатый стих» or «Римлянам восемь двадцать восемь». A quotation such as “For God so loved the world” brings a suggestion.
5. With a verse on screen, try “next verse”, “previous verse” or “verse seventeen”.

With **Auto-show spoken references** on, a single clear reference goes straight to the audience. [See a named verse on screen](scripture-live.png). Quotations, unfinished references and doubtful readings always wait for the operator. Leave automatic display off until you have heard your own preacher and your own hall in a rehearsal.

One language is active at a time. The Bible edition determines the verse numbering. [Measure recognition](../CONTRIBUTING.md#measure-speech-recognition) with your own recordings or with a voice of Windows.

## Following a song

1. Open a presentation with the slides in the order in which you sing them. If you sing the chorus twice, include it twice. Efir compares the visible lyrics, a second text included.
2. Open **Follow vocals**. In **Song recognition settings** choose the **Spoken language** and the audio source. Select **Songs** to listen for lyrics only, or **Auto** to include Scripture.
3. Start the microphone with **Follow the singer** off and watch the suggested slide. A clean vocal channel works much better than the whole mix. Try your own singers and instruments in rehearsal.
4. Put the first slide on the screen, then turn on **Follow the singer**. An exact ending brings up the next slide. If an ending is missed, the next line can catch up. Choosing a slide by hand pauses following.

The matcher knows contractions such as “we’re” and “we are”, long vowels and some words split across beats. Short phrases, approximate endings and conflicting matches never turn a slide. The last line of a song may need your hand. Both models learned from speech, so loud music, harmony and strong echo reduce accuracy.

## Bible editions

The Synodal translation, the Berean Standard Bible (BSB), the World English Bible Updated (WEBP) and the American Standard Version of 1901 are included. All four are in the public domain, see the [sources](../NOTICE.md#included-bible-editions).

Add other editions that you may use with **Import Bible** in the Bible window. It reads JSON, SQLite modules in the MyBible format and ZIP archives with one of them. Editions differ in names and numbering of some chapters. Check both texts before you show two editions side by side.

## Run from source

You need Windows x64, [uv](https://docs.astral.sh/uv/getting-started/installation/) and [Node.js](https://nodejs.org/) 22.22 or newer. Clone the repository or unpack its [ZIP](https://github.com/exserega/efir-worship/archive/refs/heads/main.zip) and run in its folder

```powershell
.\Start-Efir.ps1
```

The first start downloads Python 3.12 and the locked packages and builds the desk. Then open `http://127.0.0.1:8772/` in Chrome or Edge. Ctrl+C stops the server. After an update run `.\Start-Efir.ps1 -Rebuild`. `.\Start-Efir.ps1 -Check` tries the server on a temporary library without opening anything.

The script runs these commands. Use them if scripts are disabled on your computer

```powershell
cd app
uv sync --locked --python 3.12 --all-extras
cd frontend
npm.cmd ci
npm.cmd run build
cd ..
.\.venv\Scripts\python.exe -m backend.supervisor --host 127.0.0.1 --port 8772
```

`--all-extras` adds speech, NDI input and the adapter for a song catalog in Firestore. Name a single group with `--extra speech`, `--extra ndi` or `--extra firestore`, or leave them out.

A source checkout keeps its library in `app/.data`. For a second instance set another port and `EFIR_DB_PATH`. Keep the service on 127.0.0.1.

### Speech models

Run this once. It downloads both models, about 108 MB for English and 248 MB for Russian, checks their SHA-256 digests and keeps them in `.local/models`. Add `-Language en` for English alone.

```powershell
.\app\asr\setup.ps1
```

### Windows host

The browser is enough for development. For managed display windows install the .NET 10 SDK, start the server and run in another terminal

```powershell
dotnet restore app/desktop/Efir.Desktop.csproj --locked-mode
dotnet run --no-restore --project app/desktop/Efir.Desktop.csproj -c Release -- http://127.0.0.1:8772/ --rehearsal
```

Rehearsal mode does not reuse saved monitor assignments.

### Build the setup program

```powershell
uv run --no-project --python 3.12 packaging/build.py --zip
```

This makes the portable copy in `.local/release`. Add `--installer` if [Inno Setup](https://jrsoftware.org/isinfo.php) is installed. [GitHub Actions](../.github/workflows/release.yml) builds the published files in the same way.

### English Bible data

The editions are in the repository and need no download. To verify them, save the three original ZIPs linked in [NOTICE](../NOTICE.md#included-bible-editions) to a separate folder with their original names and run

```powershell
cd app
uv run --locked python -m translations.build_english C:\path\to\archives --check
```

The converter checks the SHA-256 of each file against [the catalog](../app/translations/catalog.json), validates the book order and addresses, then compares the JSON with the bundled edition. Without `--check` it writes the three compressed files again. If eBible updates an archive, review the text changes, rights and counts before you change the digest.

### Search by meaning

An optional search for Russian texts that finds a verse by its meaning. It is separate from the built-in word search and runs on the processor. Stop the server and run from the root after the first start. Build the index again when editions change.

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

Set the same environment variable in later terminals. The Windows release does not include this search.

### Optional connections

A hosted song catalog in Firestore, phone cameras, NDI and web pages as video sources stay off until you configure them. Use them on a network you trust.
