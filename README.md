<img src="docs/icon.png" alt="" width="72" align="right">

# Efir (Эфир): free church presentation software for Windows

[На русском](docs/ru.md) · [Setup guide](docs/setup.md) · [What’s new](CHANGELOG.md) · [Contribute](CONTRIBUTING.md)

[![Windows checks](https://github.com/exserega/efir-worship/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/exserega/efir-worship/actions/workflows/checks.yml)
[![Latest release](https://img.shields.io/github/v/release/exserega/efir-worship?label=release)](https://github.com/exserega/efir-worship/releases/latest)
[![License: GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-2f6f5e)](LICENSE)

Efir shows song lyrics, Bible verses and video on the projector, the stage monitor and the stream. It is a free, open-source alternative to ProPresenter, and it listens:

- **The preacher names a verse, and Efir can put it on the screen.** “John chapter three, verse sixteen” is enough.
- **The band sings, and Efir can turn the slides.** It compares the voice with the words of the open song.
- **It all happens on your computer.** Speech recognition for English and Russian is included. No account, no subscription, no cloud.

### [Download Efir for Windows](https://github.com/exserega/efir-worship/releases/latest/download/Efir-Worship-Setup.exe)

Windows 10 or 11, 64-bit, about 370 MB, no administrator rights. Also as a [portable copy](https://github.com/exserega/efir-worship/releases/latest/download/Efir-Worship-Portable.zip) for a USB drive. Windows does not know this new program yet and [asks before it starts](docs/setup.md#windows-protected-your-pc).

![A voice says “Let us open Philippians, chapter four, verse thirteen”, and the verse appears on the audience screen. Then a singer begins, and the slides of the song follow line by line.](docs/demo.gif)

*The real desk and the real recognizer. The voice is synthesized. The hymn and the background come with the program.*

## During a service

| What happens | What Efir does |
| --- | --- |
| The preacher says “First Corinthians thirteen, verses four through seven” | Finds the passage in your Bible edition. With **Auto-show** on, verse 4 goes straight to the screen, and **Next** leads through the passage verse by verse. |
| Somebody quotes half a verse | Press **Ctrl+K** and type the words you remember. All editions are searched, or only the one that you chose in the Bible window. |
| The band starts a song that is not in the plan | Press **Ctrl+F** and type any line of it. The song opens at that line. |
| The singer repeats the chorus | With **Follow the singer** on, the slides go along, repeats included, as long as the song lists the chorus every time it is sung. Choose a slide by hand, and Efir leaves the song to you. |
| Musicians need to see ahead | The stage monitor shows the current slide and the next lines. Your own layout can add a clock, a timer and notes. |
| The stream needs the words too | OBS takes lyrics and verses through a Browser Source. The camera stays visible behind them. |
| The internet goes down | Nothing changes. Songs, speech recognition and the Bibles are on the computer: the Berean Standard Bible, the World English Bible, the American Standard Version and the Russian Synodal translation. |

One operator can run all of it with a keyboard or a presentation clicker. Automatic display is off until you turn it on.

## See it

### One slide, three screens

Click a slide once. The hall reads it over your background, the musicians also see what comes next, and OBS lays the words over the camera.

[![The same slide in four places: large in the hall over a starry sky, on the stage monitor with the next lines, a clock and a timer, on the stream over the camera, and marked as live in the slide grid of the operator.](docs/outputs.jpg)](docs/outputs.jpg)

### Find Scripture by the words you remember

Press **Ctrl+K** and type `God so loved the world`. John 3:16 appears in three English editions with the matching words marked. **Enter** prepares the verse while the room still sees the song. `Jn 3:16`, `1 Cor 13:4-7` and whole lists such as `Jn 3:16; Rom 8:28` work too. NIV, ESV and KJV are not included. If your church has the right to use another edition, you can [import it](docs/setup.md#bible-editions).

[![The operator searches for “God so loved the world” while the audience still sees the song. John 3:16 is highlighted in three editions.](docs/scripture-search.png)](docs/scripture-search.png)

### Show a verse when it is named

Open **Spoken verses**, start the microphone and turn on **Auto-show spoken references**. One clearly named verse goes to the screen. A quotation, or a name that could mean two verses, waits for your decision.

[![The desk heard “let us open philippians chapter four verse thirteen”. Auto-show is on, Philippians 4:13 is live over the song, and 4:14 is next.](docs/scripture-live.png)](docs/scripture-live.png)

### Let the song follow the singer

The **Lyrics** panel shows what Efir heard, the line that is sung now and the next one. Put the first slide on the screen and turn on **Follow the singer**. Near the end of each slide the next one appears.

[![The singer finishes “That saved a wretch like me”. The audience already sees the next slide.](docs/lyrics-live.png)](docs/lyrics-live.png)

### Find a song by any line

[![A search for “grace will lead” finds verse 3 of “Amazing Grace” while verse 1 remains on screen.](docs/lyrics-search.png)](docs/lyrics-search.png)

### Start with something beautiful

A new library opens with ten classic hymns, such as *Amazing Grace*, *Holy, Holy, Holy* and *It Is Well with My Soul*, and with fifteen backgrounds: mountains, stars, sea, northern lights and three moving ones. The slides hold only words. Click a picture under **Media**, and it lies beneath them on the screen. A Bible verse is just the text and its reference, without a panel.

## Your first ten minutes

1. Install and start Efir. It opens in English or Russian, like your Windows, with a short sample service and a few hymns in the plan. The screens are off, so you can press anything.
2. Press **Ctrl+K**, type `Jn 3:16` and press **Enter**. The verse waits in the preview. **Enter** again shows it.
3. Press **Ctrl+F** and choose **New song**. Type the name, paste the words, and check how they are divided into slides. Headings such as *Verse 1* and *Chorus* are understood.
4. Open **Settings → Screens** with **Ctrl+,**. Choose the projector in the **Audience** row and the monitor of the musicians in the **Main stage** row. Then turn on **Audience screen** and **Stage monitor** at the top right. Now the room sees what you show.
5. Connect the sound of the mixer and choose that input in **Settings → Audio**. Open **Spoken verses**, press **Turn on** and say a verse. Rehearse once before you turn on automatic display in a service.

Efir does not open PowerPoint, PDF or ProPresenter files. Save such slides as pictures and add them under **Media**.

The [setup guide](docs/setup.md) covers updates, backups, OBS, speech and everything optional.

## Efir and ProPresenter

ProPresenter is the standard of large productions and does much that Efir does not. The table shows the main differences.

| | Efir | ProPresenter 22.1 |
| --- | --- | --- |
| Price | Free | [$289 a year or $29 a month](https://support.renewedvision.com/hc/en-us/articles/35579747176083-Renewed-Vision-Pricing-and-Renewal-Process) for one seat |
| Source code | Open, GPL-3.0 | Closed |
| Shows verses named by the preacher | Yes, English and Russian | Not in its [feature list](https://www.renewedvision.com/propresenter/all-features) |
| Turns slides with the singer | Yes, English and Russian | Not in its feature list |
| Systems | Windows | macOS and Windows |
| Screens | Audience, stage monitors, OBS | Many screens, edge blending, masks, NDI, key and fill |
| Automation | Keys and clickers | MIDI, DMX, macros, calendar, API, network link |
| Songs from services | Paste the text from SongSelect or any page | SongSelect with reporting to CCLI, MultiTracks, Planning Center |
| Help | Questions on GitHub, answered in free time | Paid team, seven days a week |

*Read on the vendor’s site on 2 January 2027.* If you need the right-hand column, ProPresenter is worth its price. You can also use both: Efir can hear a verse and send it to a [message in ProPresenter](docs/setup.md#propresenter).

Other free programs are worth a look too: [FreeShow](https://freeshow.app), [OpenLP](https://openlp.org) and [Quelea](https://quelea.org) also run on macOS and Linux.

## What is tested, and what is not

- Every change runs more than 600 automated tests. Before a release, GitHub installs the program on a clean Windows, starts it, says a verse into it, updates it and removes it.
- A Windows voice read 108 English and 121 Russian test phrases, worded the way preachers name a verse. Efir found the verse in 100 and 115 of them, usually within a second after the phrase. In 89 and 112 it was sure enough to show the verse without the operator. A live preacher, a strong accent or an echoing hall is harder, and nobody has measured that yet.
- Following a song was tried with synthesized speech and six recordings of one singer. Loud drums, choirs and improvisation will confuse it.
- Efir began as the desk of one church, which runs its own edition at its services. This public edition is new. If your church tries it, [tell us how it went](https://github.com/exserega/efir-worship/issues/new/choose), good or bad.

Keep a hand on the keyboard. The operator always has the last word.

## Take part

You do not have to write code. A verse that Efir misheard, a projector that looks wrong or an unclear English label is a [useful report](https://github.com/exserega/efir-worship/issues/new/choose). Developers start with [CONTRIBUTING.md](CONTRIBUTING.md). Most wanted now: reports from real halls, English wording, and more languages for speech and for the interface.

Efir is written with AI coding agents, mostly Codex and Claude. The maintainer decides what gets built, and the tests above check every change.

## License

Efir is free software under the [GNU General Public License, version 3 only](LICENSE). You may use, study, change and share it under those terms. [Bible editions, speech models and other components](NOTICE.md) keep their own licenses. [Privacy and security](SECURITY.md).

ProPresenter is a registered trademark of Renewed Vision, LLC. Efir is an independent project and is not affiliated with, endorsed by or sponsored by Renewed Vision.
