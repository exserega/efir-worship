# Efir · Эфир

[Руководство на русском](docs/ru.md) · [Setup and optional features](docs/setup.md) · [Contribute](CONTRIBUTING.md)

Efir is a Windows worship presentation desk for volunteers running slides, Scripture and livestreams. It runs locally. An operator can prepare a verse while the congregation still sees the current song, then send it to the room or to OBS.

Built and used in our own church. The public edition includes a **Russian and English interface**, a sample service and four searchable Bible editions. A church can try the core workflow without an account, API key, model download or paid presentation software.

![Operator desk with the six slides from the demo service](docs/console.png)

## Try it on Windows

Use Windows x64, PowerShell, [uv](https://docs.astral.sh/uv/getting-started/installation/) and [Node.js](https://nodejs.org/) 22.22 or newer with npm. Download the [source ZIP](https://github.com/exserega/efir-worship/archive/refs/heads/main.zip) and extract it, or clone the repository. In the folder containing `Start-Efir.ps1`, run

```powershell
.\Start-Efir.ps1
```

The first build uses the internet to install locked dependencies and Python 3.12 through uv. Once the server is ready, open [the desk](http://127.0.0.1:8765/) in Chrome or Edge on the same computer. Keep the terminal open. Stop with Ctrl+C. After updating the source, run `.\Start-Efir.ps1 -Rebuild`. See [manual setup](docs/setup.md) if scripts are disabled.

The desk starts in Russian. Open **Эфир → English** in the browser, or press **Ctrl+,** and choose **Общее → Язык приложения → English**. Save any edits before confirming the reload. The interface, speech recognition and Bible edition are separate choices. [More about languages](docs/setup.md#interface-language).

![English desk with a John 3:16 search across three Bible editions](docs/english-interface.png)

1. Stay in **Prepare** mode. Select a slide to see its preview.
2. Press **Ctrl+K** for the Bible. Select **World English Bible Updated (WEBP)** and type `Jn 3:16`. Press Enter once to prepare it. Check the preview before sending anything live.
3. Choose **Berean Standard Bible (BSB)**, search for `Ps 23:1` and press Enter once. Now select **American Standard Version 1901 (ASV)** as the second translation to compare the texts. You can also search by phrase, such as `God so loved the world`.
4. Switch to **Синодальный перевод** for `Ин 3:16`. Each edition keeps its own book names and numbering.

Efir builds its offline index on startup for missing editions. Written passage lists also accept abbreviations and ranges such as `Jn 3:16; 1 Cor 13:4-7; Rom 8:28`. See the [sources and redistribution terms](NOTICE.md#included-bible-editions).

![John 3:16 in the Berean Standard Bible and American Standard Version side by side](docs/scripture.png)

## During a service

| Operator task | What Efir does |
| --- | --- |
| Prepare the next item | Edit slides, arrange a playlist and rehearse with the outputs disabled. |
| Run multiple displays | Send separate views to the audience, stage and OBS. The Windows host manages output windows. |
| Follow a sermon | Find references and quotations with optional local [English](docs/setup.md#english-speech) or [Russian](docs/setup.md#russian-speech) speech recognition. |
| Follow the singers | Match recognized words against local songs in [English](docs/setup.md#following-english-songs) or Russian. Optional automatic following moves between adjacent slides of the same song. A manual slide change pauses it. |
| Keep the existing setup | Use the [Scripture assistant](http://127.0.0.1:8765/scripture/assistant) with an optional local ProPresenter integration. |

Try saying “John chapter three verse sixteen” after [installing English speech](docs/setup.md#english-speech). The desk suggests the matching text in the installed English editions. Test your microphone, room noise and timing in rehearsal. Manual control stays available. This release does not include an external church catalog, cloud interpreting service or private media. Some controls for optional integrations remain visible. See [scope and limitations](docs/setup.md).

## Maintaining Efir

The [maintainer](https://github.com/exserega) uses this repository to track the public edition. Contributions are particularly useful for English search examples, display testing at different Windows scaling levels and reproducible reports from other churches. Start with the [test guide](CONTRIBUTING.md), [Windows verification](https://github.com/exserega/efir-worship/actions/workflows/checks.yml) and [release notes](CHANGELOG.md).

## License

Efir's original code is free software under the [GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`). You can run, study, modify and redistribute it under those terms.

[Bible editions and third-party components](NOTICE.md) · [Privacy and security](SECURITY.md)
