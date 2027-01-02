# Setup guide

[Install](#install-on-windows) · [Updates and backups](#updates-backups-and-removal) · [Screens](#screens) · [OBS](#obs) · [Speech](#speech-recognition) · [Following a song](#following-a-song) · [Run from source](#run-from-source)

## Install on Windows

1. Download [Efir-Worship-Setup.exe](https://github.com/exserega/efir-worship/releases/latest/download/Efir-Worship-Setup.exe) and run it. It installs for your Windows user and does not ask for an administrator.
2. Start **Efir Worship** from the Start menu. The first start prepares the Bible search and can take half a minute, later ones a few seconds.
3. The desk opens with a sample service, ten hymns, fifteen backgrounds and all screens off. Closing the desk also stops its local server.

Efir needs 64-bit Windows 10 (version 1809 or newer) or Windows 11 and about 3 GB of free disk space, plus room for your media. It draws its windows with Microsoft Edge WebView2, which is part of Windows 11 and of an up-to-date Windows 10. If it is missing, the setup program gets it from Microsoft.

### “Windows protected your PC”

Efir has no paid signing certificate yet, so Windows warns about every new version. Choose **More info**, then **Run anyway**. Your browser may warn even earlier that the file is not commonly downloaded. In Microsoft Edge open the menu **…** next to the file, choose **Keep**, then **Show more → Keep anyway**.

If the window says **Smart App Control blocked an app that may be unsafe**, there is no **Run anyway**. This protection is active on some Windows 11 computers. It blocks programs without a signature and allows no exception for a single program. It can only be turned off as a whole, in **Windows Security → App & browser control → Smart App Control settings**. Windows may not let you turn it on again without reinstalling, so first ask the person who looks after the computer.

To be sure that the file is ours, compare its checksum with `SHA256SUMS.txt` on the [release page](https://github.com/exserega/efir-worship/releases/latest)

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

- **Update.** Efir tells you about a new version after it starts, but not while a screen is on. Press **Update**, keep working during the download, then press **Install now**. Efir closes for about a minute and opens again. **Help → Check for updates** does the same at any time. Songs, plans and settings stay. Efir saves a copy of the library before it changes its format.
- **What the check sends.** Efir asks GitHub for the number of the latest release and sends its own version, nothing about you or your library. Turn this off with **Help → Tell me about new versions**. Without the internet Efir works as usual. It installs a file only if its checksum matches the one that GitHub publishes.
- **From 0.3.0 or older.** These versions cannot update themselves. Run the new setup program once. A portable copy is always updated by hand.
- **Where the library is.** In `%LOCALAPPDATA%\Efir Worship\library`. Paste this address into Explorer. Songs and plans are in `efir.sqlite3`, pictures, video and music in the folder `efir.sqlite3.media`. To move to another computer, close Efir on both and copy the whole `library` folder.
- **Backups.** Efir copies `efir.sqlite3` at start if the last copy is older than 12 hours, and keeps the seven newest in `efir.sqlite3.backups`. This needs about 650 MB of free space. Press **Settings → General → Back up** before an important service. The copies do not include media. For a complete backup close Efir and copy the whole `library` folder.
- **Going back to a copy.** Close Efir. In `library` rename `efir.sqlite3`, so that you can still return to it. Copy the file that you need from `efir.sqlite3.backups` to `library` and name it `efir.sqlite3`.
- **Removal.** Use **Settings → Apps** in Windows. The library stays in its folder until you delete it.
- **Something went wrong.** The log is `%LOCALAPPDATA%\Efir Worship\logs\server.log`. Attach the lines around the error to your [report](https://github.com/exserega/efir-worship/issues/new/choose) and remove anything private.

## Screens

Connect the projector and the stage monitor before the service and choose **Extend these displays** in Windows. In Efir open **Settings → Screens** and choose the projector in the **Audience** row and the monitor of the musicians in the **Main stage** row. Then turn on **Audience screen** and **Stage monitor** at the top right of the desk (**Ctrl+1** and **Ctrl+2**). Until then they show the Windows desktop.

Efir remembers the last monitor of each output. It starts with the outputs off, unless you change that in **Settings → General**. Choose the shape of the audience screen in **Settings → Screens** too, such as 16:9, 4:3 or a wide LED wall. Previews and themes follow it.

If you use Efir in a browser instead of the Windows program, switching on the audience or the stage opens its window. Drag it to the projector and press F11. The same pages have fixed addresses

| Address | What it shows |
| --- | --- |
| `http://127.0.0.1:8772/display/audience` | The audience screen |
| `http://127.0.0.1:8772/display/stage` | The stage monitor |
| `http://127.0.0.1:8772/display/obs` | Lyrics and verses for OBS, transparent background |

### OBS

Add a **Browser** source in OBS with the address `http://127.0.0.1:8772/display/obs`, width 1920 and height 1080. Turn on **OBS** in **Settings → Screens**. Its button then also appears at the top right of the desk. The words appear over your camera, because the background of the hall stays out of the stream. To send it there as well, turn on **Settings → Screens → Background in OBS**.

### ProPresenter

Efir can listen for verses and send them to ProPresenter on the same computer. In ProPresenter turn on the network API and create a message named **Эфир — Писание**. Its text must contain only the two text tokens **Scripture** and **Reference**. In Efir enter the port in **Settings → Network** and press **Check**. Then open the [Scripture assistant](http://127.0.0.1:8772/scripture/assistant), press **Output · Efir** and choose **ProPresenter**. Efir changes only this message.

## Interface language

Efir starts in the language of Windows. Russian, Belarusian, Kazakh, Kyrgyz, Tajik and Uzbek systems open the desk in Russian, all others in English. To change it, press **Ctrl+,** and choose **General → Language** (**Общее → Язык приложения** in Russian). Save edits and stop the microphone before you confirm the reload.

The interface, the spoken language and the Bible edition are three separate choices. Slides, songs and plan names are never translated.

## Speech recognition

Efir recognizes English and Russian on the processor of your computer. It needs neither a cloud account nor a graphics card, and the sound stays on the computer. The Windows release includes both languages.

1. Take the sound from the mixer if you can: a cable into the line or USB input, or Dante. A laptop microphone in the hall hears more echo than speech.
2. Open **Settings → Audio** and find **Speech**. Choose the **Spoken language**, set **Input** to **Windows mic / DVS** and pick the mixer under **Device**, or choose **Dante Via**. If the list is empty, press **Open device list**. **Check** shows the level without recording. Until you choose a language, speech follows the language of the interface.
3. Open **Spoken verses**, press **Turn on** and wait for **Listening**. **No signal** means that the input stays silent. The button **Audio input and Bible filter** opens **Search in**, where you can choose one Bible instead of all.
4. Name a verse and pause briefly. In English try “John chapter three verse sixteen”, “First Corinthians thirteen verses four through seven” or “Romans eight twenty eight”. In Russian try «Евангелие от Иоанна, третья глава, шестнадцатый стих» or «Римлянам восемь двадцать восемь». A quotation such as “For God so loved the world” brings a suggestion.
5. With a verse on screen, try “next verse”, “previous verse” or “verse seventeen”.

With **Auto-show spoken references** on, a single clear reference goes straight to the audience. [See a named verse on screen](scripture-live.png). Quotations, unfinished references and doubtful readings always wait for the operator. Leave automatic display off until you have heard your own preacher and your own hall in a rehearsal.

One language is active at a time. The Bible edition determines the verse numbering. [Measure recognition](../CONTRIBUTING.md#measure-speech-recognition) with your own recordings or with a voice of Windows.

## Following a song

1. Open a presentation with the slides in the order in which you sing them. If you sing the chorus twice, include it twice. In the song text the heading *Chorus* with no words under it repeats the earlier chorus. Efir compares the visible lyrics, a second text included.
2. Open **Follow vocals**. It uses the same language and input as spoken verses. Select **Songs** to listen for lyrics only, or **Auto** to include Scripture.
3. Start the microphone with **Follow the singer** off and watch the suggested slide. A clean vocal channel works much better than the whole mix. Try your own singers and instruments in rehearsal.
4. Put the first slide on the screen, then turn on **Follow the singer**. An exact ending brings up the next slide. If an ending is missed, the next line can catch up. Choosing a slide by hand pauses following.

The matcher knows contractions such as “we’re” and “we are”, long vowels and some words split across beats. Short phrases, approximate endings and conflicting matches never turn a slide. The last line of a song may need your hand. Both models learned from speech, so loud music, harmony and strong echo reduce accuracy.

## Bible editions

The Synodal translation, the Berean Standard Bible (BSB), the World English Bible Updated (WEBP) and the American Standard Version of 1901 are included. All four are in the public domain, see the [sources](../NOTICE.md#included-bible-editions).

Turn all screens off, then add other editions that you may use with **Import Bible** in the Bible window. It reads JSON, SQLite modules in the MyBible format and ZIP archives with one of them. Editions differ in names and numbering of some chapters. Check both texts before you show two editions side by side.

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

A source checkout keeps its library in `app/.data`. To take it into the installed program, close both and copy the contents of `app/.data` to the `library` folder. For a second instance set another port and `EFIR_DB_PATH`. Keep the service on 127.0.0.1.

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
