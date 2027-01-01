# Efir · Эфир

[Руководство на русском](docs/ru.md) · [Setup and optional features](docs/setup.md) · [Contribute](CONTRIBUTING.md)

**Find a Bible verse from a few words. Show it when the preacher names it. Follow a song line by line.** Efir is a free, open-source worship presentation app for Windows, built and used in our church.

Search works offline with four included Bible editions and your own song library. The desk and local speech recognition support English and Russian. [Start on Windows](#try-it-on-windows) · [Set up English speech](docs/setup.md#english-speech) · [Set up Russian speech](docs/setup.md#russian-speech)

## Find Scripture by the words you remember

Press **Ctrl+K** and type `God so loved the world`. The results highlight the words in John 3:16 across three English editions. Press **Enter** once to prepare a verse. The song on the audience screen stays in place while you check the wording.

[![The operator searches for “God so loved the world” while the audience still sees the song. John 3:16 is highlighted in WEBP, ASV and BSB.](docs/scripture-search.png)](docs/scripture-search.png)

## Show a spoken reference automatically

Open **Spoken verses**, start the microphone and enable **Auto-show spoken references**. When the preacher says “John chapter three verse sixteen”, Efir can put John 3:16 on screen. **Next** leads to John 3:17. A quotation without a clear reference gives the operator a suggestion to review.

[![The desk heard “John chapter three verse sixteen”. Auto-show is on, John 3:16 is live and John 3:17 is next.](docs/scripture-live.png)](docs/scripture-live.png)

## Find a song by its lyrics

Open **Follow vocals** and type a line into **Song lyrics**. In this example, `every voice` finds both repeats of the chorus in *Morning Light* on slides 2 and 7. Use **↑ ↓** and **Enter** to prepare the matching slide without changing the live output.

[![A search for “every voice” finds both occurrences of the chorus while the opening line remains on screen.](docs/lyrics-search.png)](docs/lyrics-search.png)

## See what’s being sung and what comes next

The **Lyrics** panel shows the words Efir heard, the matching line (**Now**) and the next line (**Next**). Start the song on its first slide. With **Follow the singer** enabled, Efir can advance to the next slide in that song as the current line ends. Select a slide manually to pause automatic switching.

[![Efir recognizes “Every voice will sing Your praise” on slide 2. The audience already sees the next line on slide 3.](docs/lyrics-live.png)](docs/lyrics-live.png)

These 1980 × 1080 screenshots use an original demo song and synthesized speech. Try the [song workflow](docs/setup.md#following-english-songs) with your singers and backing music in rehearsal. Manual search works without a microphone or speech model.

## Try it on Windows

Use Windows x64, PowerShell, [uv](https://docs.astral.sh/uv/getting-started/installation/) and [Node.js](https://nodejs.org/) 22.22 or newer with npm. Download the [source ZIP](https://github.com/exserega/efir-worship/archive/refs/heads/main.zip) and extract it, or clone the repository. In the folder containing `Start-Efir.ps1`, run

```powershell
.\Start-Efir.ps1
```

The first build uses the internet to install locked dependencies and Python 3.12 through uv. Once the server is ready, open [the desk](http://127.0.0.1:8765/) in Chrome or Edge on the same computer. Keep the terminal open. Stop with Ctrl+C. After updating the source, run `.\Start-Efir.ps1 -Rebuild`. See [manual setup](docs/setup.md) if scripts are disabled.

The desk starts in Russian. Open **Эфир → English** in the browser, or press **Ctrl+,** and choose **Общее → Язык приложения → English**. Save any edits before confirming the reload. The interface, speech recognition and Bible edition are separate choices. [More about languages](docs/setup.md#interface-language).

1. Stay in **Prepare** mode. Select a slide to see its preview.
2. Press **Ctrl+K** for the Bible. Select **World English Bible Updated (WEBP)** and type `Jn 3:16`. Press Enter once to prepare it. Check the preview before sending anything live.
3. Choose **Berean Standard Bible (BSB)**, search for `Ps 23:1` and press Enter once. Now select **American Standard Version 1901 (ASV)** as the second translation to compare the texts. You can also search by phrase, such as `God so loved the world`.
4. Switch to **Синодальный перевод** for `Ин 3:16`. Each edition keeps its own book names and numbering.

Efir builds its offline index on startup for missing editions. Written passage lists also accept abbreviations and ranges such as `Jn 3:16; 1 Cor 13:4-7; Rom 8:28`. See the [sources and redistribution terms](NOTICE.md#included-bible-editions).

## During a service

| Operator task | What Efir does |
| --- | --- |
| Prepare the next item | Edit slides, arrange a playlist and rehearse with the outputs disabled. |
| Run multiple displays | Send separate views to the audience, stage and OBS. The Windows host manages output windows. |
| Keep the existing setup | Use the [Scripture assistant](http://127.0.0.1:8765/scripture/assistant) with an optional local ProPresenter integration. |

## Maintaining Efir

The [maintainer](https://github.com/exserega) uses this repository to track the public edition. Contributions are particularly useful for English search examples, display testing at different Windows scaling levels and reproducible reports from other churches. Start with the [test guide](CONTRIBUTING.md), [Windows verification](https://github.com/exserega/efir-worship/actions/workflows/checks.yml) and [release notes](CHANGELOG.md).

## License

Efir's original code is free software under the [GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`). You can run, study, modify and redistribute it under those terms.

[Bible editions and third-party components](NOTICE.md) · [Privacy and security](SECURITY.md)
