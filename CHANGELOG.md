# Release notes

## Unreleased

- Install Efir like any other Windows program, or unpack a portable copy. One icon starts the local server and the desk, closing the desk stops both. Python, Node.js and a terminal are no longer needed.
- Recognize English and Russian speech on the computer itself, with both languages included in the program. One small engine replaces the separate Python environment with PyTorch. [Speech recognition](docs/setup.md#speech-recognition).
- Show a spoken verse in a room with a loud projector or fan. A phrase used to end only when the room became silent.
- Understand more ways to name a verse, and the usual slips of the recognizers, such as “John three hundred sixteen” or «плач иеремия».
- Follow Russian songs and find quotations with number words. The recognizer writes “7 светильников” where the slide says “семь светильников”.
- Show errors of the server, notices of the recognizer and quotation marks in the language of the desk.
- Paste a whole song from SongSelect or a web page. A line such as “The bridge is silver” stays a lyric, more ways to write *Verse 1* and *Chorus* are understood, and the authors with the CCLI number go to a last slide that the show skips.
- Recognize the language of a song and of its second text by the letters. Change it for the whole song at once.
- Offer NDI, web pages, search by meaning and the hosted song catalog only where they are installed.
- Press **Ctrl+F**, type any line, and the song opens at that line. The same words can be searched in the Bible. The edition that you use comes first in every list of verses.
- Arrows, Page Down and Space drive the show after a click in the library too. Letters typed on the **Songs** tab go to the song search.
- Switching on the audience or the stage in a browser opens its window. There is never a second one.
- Keep the camera visible behind the words in OBS. A background for the hall no longer covers the stream. **Settings → Screens → Background in OBS** brings it back.
- See the words that Efir heard on a Russian desk too. The line under **Слушаю** showed the name of the microphone.
- Show the clock on the stage monitor and in overlays the way the desk language writes it, such as 2:05:09 PM.
- Start in English or Russian, following the language of Windows, with a sample service in the same language.
- Recognize speech when the Windows user name or the program folder contains non-English letters.
- Keep the microphone off until the operator starts it. **Start listening when the desk opens** is now a choice instead of the default.
- Use port 8772 in the server, the desk and the documentation. Change the address of an OBS Browser Source made with an earlier source version.
- Source checkouts install speech with `app/asr/setup.ps1`. The folders `.local/asr`, `.local/asr-en`, `.local/models/gigaam` and `.local/models/zipformer-en` are no longer used.

- Improve [song following](docs/setup.md#following-a-song) for contractions, sustained vowels and split words. Keep uncertain matches as hints and distinguish repeated choruses from different lines with a shared ending.

- Switch between English and Russian on the desk, in the Scripture assistant and in the Windows operator menu. The choice stays local to the browser profile. [Interface language](docs/setup.md#interface-language).

- Choose English or Russian for local speech recognition on the desk and in the Scripture assistant. It suggests spoken Bible references, ranges, quotations and follow-up verses.

- Search three English editions offline. Berean Standard Bible and American Standard Version (1901) join World English Bible Updated.
- Use short book names in searches and passage lists, including `Jn 3:16`, `1 Cor 13:4-7` and `Ps 23:1`. Exact address lookups use a dedicated SQLite index.
- Switching editions opens a valid chapter even when the new edition uses different book names. A selection never follows a fallback to a different chapter.
- Verify the English editions against pinned eBible sources with [the offline converter](docs/setup.md#english-bible-data).

## 0.1.0 · First source preview

Built from the version developed for a local church. This repository starts with a clean snapshot to keep private deployment history and church materials separate.

- Prepare a service on Windows, then send slides to the room, stage and OBS.
- Rehearse with a six-slide sample plan. Search the Synodal and World English Bible Updated editions offline.
- Use the optional local Russian speech adapter to suggest Scripture and follow lyrics. Manual intervention pauses automatic song following.
- Run the included smoke check against a temporary library without enabling any live display or microphone.

The interface is Russian. English Scripture search uses English book names. The optional hosted catalog and local model weights are not part of this source release. The automated voice scenario uses simulated transcripts. Rehearse on your own equipment before a live service.
