# Release notes

## 0.4.0 · Efir updates itself

Download [Efir-Worship-Setup.exe](https://github.com/exserega/efir-worship/releases/download/v0.4.0/Efir-Worship-Setup.exe) for Windows 10 or 11 and run it over your version. This is the last time that you do it by hand. Windows asks before it starts a program that it does not know yet, see [what to do](https://github.com/exserega/efir-worship/blob/main/docs/setup.md#windows-protected-your-pc).

[Описание и установка на русском](https://github.com/exserega/efir-worship/blob/main/docs/ru.md#установка)

- **News about a new version.** Efir looks for it after the start and shows a small window. It never does so while a screen is on. **Do not show again until the next version** hides it.
- **One button.** Efir downloads the update while you work, checks it, installs it and opens again. A broken download continues from where it stopped.
- **Help → Check for updates** does the same at any time, and **Tell me about new versions** turns the automatic check off.
- Songs, plans and settings stay. A portable copy is still updated by hand.

## 0.3.0 · Ready to use from the first minute

Download [Efir-Worship-Setup.exe](https://github.com/exserega/efir-worship/releases/download/v0.3.0/Efir-Worship-Setup.exe) for Windows 10 or 11. Windows asks before it starts a program that it does not know yet, see [what to do](https://github.com/exserega/efir-worship/blob/main/docs/setup.md#windows-protected-your-pc).

[Описание и установка на русском](https://github.com/exserega/efir-worship/blob/main/docs/ru.md#установка)

![The first lines of Amazing Grace in white letters over a starry sky, in the hall, on the stage monitor and in the stream.](https://raw.githubusercontent.com/exserega/efir-worship/main/docs/outputs.jpg)

- **Backgrounds.** A new library has twelve photographs and three moving backgrounds, free to use. [Sources](https://github.com/exserega/efir-worship/blob/main/NOTICE.md#backgrounds-and-hymns).
- **Hymns.** Ten classic English hymns are ready to sing, three of them are in the plan.
- **Words and picture are separate.** Slides no longer bring a painted panel, frame or icon, only words. The background comes from **Media** and lies beneath them.
- **A plain Bible verse.** The standard look is the verse and its reference in a clear serif type, without a panel.
- **Calm themes.** Seven clean styles replace the decorative ones. Your own themes and slides that already use an older style stay as they are.
- The slide grid shows plain words on black, or the background that you assigned to a slide yourself.

Nothing is added to an existing library. Its slides and verses without a style of their own lose the painted panel as well. To try the new hymns and backgrounds next to it, start the [portable copy](https://github.com/exserega/efir-worship/releases/download/v0.3.0/Efir-Worship-Portable.zip) from an empty folder.

## 0.2.0 · First Windows release

Efir shows song lyrics, Bible verses and video on the projector, the stage monitor and the stream. Connect the mixer, and it can show the verse that the preacher names and turn the slides with the singer. It is free and needs no account.

Download [Efir-Worship-Setup.exe](https://github.com/exserega/efir-worship/releases/download/v0.2.0/Efir-Worship-Setup.exe) for Windows 10 or 11. Windows asks before it starts a program that it does not know yet, see [what to do](https://github.com/exserega/efir-worship/blob/main/docs/setup.md#windows-protected-your-pc).

[Описание и установка на русском](https://github.com/exserega/efir-worship/blob/main/docs/ru.md#установка)

![A voice names Philippians 4:13, and the verse appears on the audience screen. Then the slides of a song follow the singer.](https://raw.githubusercontent.com/exserega/efir-worship/main/docs/demo.gif)

Efir now installs like any other Windows program and recognizes English and Russian speech on the computer itself.

### Install and update

- One icon starts the local server and the desk, closing the desk stops both. Python, Node.js and a terminal are no longer needed. A portable copy runs from any folder.
- The desk starts in English or Russian, following the language of Windows, with a sample service in the same language.
- **Help → Check for updates** opens the latest release. Songs, plans and settings stay. [Updates and backups](https://github.com/exserega/efir-worship/blob/main/docs/setup.md#updates-backups-and-removal).

### Spoken verses

- English and Russian are included in the program. One small engine replaces the separate Python environment with PyTorch. [Speech recognition](https://github.com/exserega/efir-worship/blob/main/docs/setup.md#speech-recognition).
- A spoken verse appears in a room with a loud projector or fan too. A phrase used to end only when the room became silent.
- Efir understands more ways to name a verse, and the usual slips of the recognizers, such as “John three hundred sixteen” or «плач иеремия». It knows the books of the Bible in every Russian case.
- After a reference, “verse seventeen” or «семнадцатый стих» is enough. It stays in the chapter that was named last.
- “Genesis chapters one and two”, or “the Ten Commandments” right after a chapter, is no longer taken for a verse.
- The desk shows the words that it heard in both languages, and **No signal** if the input stays silent.
- The microphone stays off until the operator starts it. **Start listening when the desk opens** is now a choice.

### Songs

- [Following a song](https://github.com/exserega/efir-worship/blob/main/docs/setup.md#following-a-song) copes with contractions, sustained vowels, split words and numbers, in English and Russian. Repeated choruses are told apart, and uncertain matches stay hints.
- Paste a whole song from SongSelect, a hymnal or a web page. More ways to write *Verse 1* and *Chorus* are understood, also stanzas with nothing but a number and a *Chorus* without its words. A line such as “The bridge is silver” stays a lyric. Chords and repeat marks stay off the slides, and the authors with the CCLI number go to a last slide that the show skips.
- Press **Ctrl+F**, type any line, and the song opens at that line. `dont turn` finds “don’t turn” as well. The same words can be searched in the Bible.
- The language of a song and of its second text is recognized by the letters. Change it for the whole song at once.

### Scripture

- Three English editions work offline next to the Synodal translation. The Berean Standard Bible and the American Standard Version (1901) join the World English Bible Updated. The edition that you use comes first in every list.
- Type `Jn 3:16`, `Rom 8 28`, `1 Cor 13:4-7` or a whole list such as `Jn 3:16; Ps 23:1`.
- Switching editions opens a valid chapter even when the new edition names its books differently.

### During and after a service

- Efir asks before it closes while a screen is on or service mode is active.
- Opened again right after closing, it waits until the library is saved and then starts.
- After a crash the slide of this service comes back. The slide of last week’s service no longer does.
- The desk keeps starting its server again, however often it stops.
- Slides keep changing when the disk is full, and the desk says what is wrong.
- After closing, every song and plan is in one file, so a copy of that file misses nothing.

### Desk and screens

- The whole desk, the Scripture assistant and the Windows menus are available in English and Russian. [Interface language](https://github.com/exserega/efir-worship/blob/main/docs/setup.md#interface-language).
- The camera stays visible behind the words in OBS. A background for the hall no longer covers the stream. **Settings → Screens → Background in OBS** brings it back.
- Previews, Bible tiles and themes follow the shape of the real screen, from 4:3 to a wide LED wall. Every verse fits together with its reference.
- Arrows, Page Down and Space drive the show after a click in the library too. Letters typed on the **Songs** tab go to the song search.
- Switching on the audience or the stage in a browser opens its window. There is never a second one.
- NDI, web pages, search by meaning and the hosted song catalog appear only where they are installed.
- The clock on the stage monitor follows the language of the desk, such as 2:05:09 PM.
- Other websites can neither frame the desk nor send commands to it.
- A library from a newer version of Efir is left alone instead of being treated as damaged.

### If you ran Efir from source

- The server now uses port 8772. Change the address of your OBS Browser Source.
- Install speech with `app/asr/setup.ps1`. The folders `.local/asr`, `.local/asr-en`, `.local/models/gigaam` and `.local/models/zipformer-en` are no longer used.
- The desk no longer assumes a wide LED wall. Choose the shape of your screen once in **Settings → Screens**.
- The installed program keeps its own library in `%LOCALAPPDATA%\Efir Worship`. A source checkout stays with `app/.data`.

## 0.1.0 · First source preview

Built from the version developed for a local church. This repository starts with a clean snapshot to keep private deployment history and church materials separate.

- Prepare a service on Windows, then send slides to the room, stage and OBS.
- Rehearse with a six-slide sample plan. Search the Synodal and World English Bible Updated editions offline.
- Use the optional local Russian speech adapter to suggest Scripture and follow lyrics. Manual intervention pauses automatic song following.
- Run the included smoke check against a temporary library without enabling any live display or microphone.

The interface is Russian. English Scripture search uses English book names. The optional hosted catalog and local model weights are not part of this source release. The automated voice scenario uses simulated transcripts. Rehearse on your own equipment before a live service.
