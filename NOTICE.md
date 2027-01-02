# Sources and redistribution

Efir · Windows worship presentation software

Copyright © 2026–2027 Efir contributors

You may redistribute and modify the original Efir code under version 3 only of the GNU General Public License as published by the Free Software Foundation. Efir is distributed without any warranty, including the implied warranties of merchantability and fitness for a particular purpose. See [LICENSE](LICENSE) for the full terms.

SPDX-License-Identifier: GPL-3.0-only

Third-party dependencies, texts, trademarks and imported user content retain their own terms.

## Included Bible editions

| Edition | Data in this release | Source |
| --- | --- | --- |
| Синодальный перевод | 66 books, 31,169 verses | [eBible.org RUSSYN, public domain](https://ebible.org/russyn/copyright.htm) |
| World English Bible Updated | 66 books, 31,098 nonempty entries | [eBible.org ENGWEBP, public domain](https://ebible.org/engwebp/copyright.htm) |
| Berean Standard Bible (BSB) | 66 books, 31,086 entries | [eBible.org ENGBSB, public domain, BSB Publishing, LLC](https://ebible.org/engbsb/copyright.htm) |
| American Standard Version (1901) | 66 books, 31,086 nonempty entries. Outputs and previews omit square brackets around translator-supplied words. Stored and copied text retains them. | [eBible.org ENG-ASV, public domain](https://ebible.org/eng-asv/copyright.htm) |

The [WEBP VPL file](https://ebible.org/Scriptures/engwebp_vpl.zip) contains five empty rows at Luke 17:36, Acts 8:37, Acts 15:34, Acts 24:7 and Romans 16:25. These were skipped without renumbering or filling gaps from another edition. World English Bible is a trademark of eBible.org. Preserve the text if using that name.

The [BSB VPL file](https://ebible.org/Scriptures/engbsb_vpl.zip) has no empty rows. The [ASV VPL file](https://ebible.org/Scriptures/eng-asv_vpl.zip) contains 16 empty rows. Efir preserves each edition's text and verse numbers, skipping empty rows. See [reproduction instructions](docs/setup.md#english-bible-data) for the three English editions.

## Backgrounds and hymns

A new library receives the files of [app/starter](app/starter). The photographs were published on Unsplash under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) and are kept on Wikimedia Commons. They were cropped to 1920 × 1080.

| Background | Photographer | Source |
| --- | --- | --- |
| Alpine sunset | Sam Ferrara | [Matterhorn sunset 2016](https://commons.wikimedia.org/wiki/File:Matterhorn_sunset_2016_%28Unsplash%29.jpg) |
| Starry sky | Tim Foster | [Milky Way 1](https://commons.wikimedia.org/wiki/File:Milky_Way_1_%28Unsplash%29.jpg) |
| Golden sea | Good Free Photos | [Seaside At Sunrise](https://commons.wikimedia.org/wiki/File:Seaside_At_Sunrise_%28Unsplash%29.jpg) |
| Light in the forest | Kristine Weilert | [Sunrise breaking into the forest](https://commons.wikimedia.org/wiki/File:Sunrise_breaking_into_the_forest_%28Unsplash%29.jpg) |
| Northern lights | Vincent Guth | [Polar lights over dark trees](https://commons.wikimedia.org/wiki/File:Polar_lights_over_dark_trees_%28Unsplash%29.jpg) |
| Evening wave | Daniel Delle Donne | [Sunrise reflecting over ocean](https://commons.wikimedia.org/wiki/File:Sunrise_reflecting_over_ocean_%28Unsplash%29.jpg) |
| Chapel under the stars | designhorf | [Under the Milky Way](https://commons.wikimedia.org/wiki/File:Under_the_Milky_Way_%28Unsplash%29.jpg) |
| Mist over the lake | Dustin Scarpitti | [Ominous mist](https://commons.wikimedia.org/wiki/File:Ominous_mist_%28Unsplash%29.jpg) |
| Trees at dusk | Shashank Acharya | [Milky Way at Masinagudi](https://commons.wikimedia.org/wiki/File:Milky_Way_at_Masinagudi_%28Unsplash%29.jpg) |
| Foggy forest | Tobias Tullius | [Foggy Hills](https://commons.wikimedia.org/wiki/File:Foggy_Hills_%28Unsplash%29.jpg) |
| Quiet hills | Emmanuel Maceda | [Rolling hills in Briones](https://commons.wikimedia.org/wiki/File:Rolling_hills_in_Briones_%28Unsplash%29.jpg) |
| Desert sunrise | Red Morley Hewitt | [Desert Sunrise](https://commons.wikimedia.org/wiki/File:Desert_Sunrise_%28Unsplash%29.jpg) |

The moving backgrounds *Golden lights*, *Drifting light* and *Deep blue waves* were made for Efir and are released under CC0 1.0.

The words of the ten hymns are in the public domain: *Amazing Grace* (John Newton, 1779, last verse traditional), *Holy, Holy, Holy* (Reginald Heber, 1826), *It Is Well with My Soul* (Horatio Spafford, 1873), *Be Thou My Vision* (versified by Eleanor Hull, 1912), *Come, Thou Fount of Every Blessing* (Robert Robinson, 1758), *Blessed Assurance* (Fanny Crosby, 1873), *What a Friend We Have in Jesus* (Joseph Scriven, 1855), *Nothing but the Blood of Jesus* (Robert Lowry, 1876), *Jesus Paid It All* (Elvina Hall, 1865) and the *Doxology* (Thomas Ken, 1674).

## Speech recognition

Efir runs speech models on your computer with [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache License 2.0). The Windows release includes both models. In a source checkout the [setup script](app/asr/setup.ps1) downloads the same files and checks their SHA-256 digests.

| Language | Model | License |
| --- | --- | --- |
| English | [Parakeet TDT-CTC 110M PnC](https://huggingface.co/nvidia/parakeet-tdt_ctc-110m) by NVIDIA NeMo and Suno.ai | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Russian | [GigaAM v4](https://github.com/salute-developers/GigaAM) by the GigaAM team | MIT |

The sherpa-onnx project converted both models to ONNX and reduced their weights to 8 bits. [packaging/speech-models.txt](packaging/speech-models.txt) keeps the notices. See the upstream model cards for training sources.

## Windows release

The setup program and the portable copy contain Efir and the components below. Each keeps its license text inside the program folder.

| Component | License | Text in the program folder |
| --- | --- | --- |
| [Python 3.12](https://www.python.org/) | PSF-2.0 | `server/python/LICENSE.txt` |
| [Python packages](app/uv.lock), including Playwright with Node.js | MIT, BSD, Apache-2.0, PSF-2.0 and others | `server/python/Lib/site-packages`, in each `*.dist-info/licenses` and in `playwright/driver` |
| [sherpa-onnx 1.12.40](https://github.com/k2-fsa/sherpa-onnx/tree/v1.12.40), which contains [eSpeak NG](https://github.com/csukuangfj/espeak-ng/tree/f6fed6c58b5e0998b8e68c6610125e2d07d595a7) and [piper-phonemize](https://github.com/csukuangfj/piper-phonemize/tree/78a788e0b719013401572d70fef372e77bff8e43) | Apache-2.0, eSpeak NG under GPL-3.0-or-later, piper-phonemize under GPL-3.0 | `server/python/Lib/site-packages/sherpa_onnx-*.dist-info/licenses`, `LICENSE.txt` |
| Speech models for English and Russian | CC BY 4.0, MIT | `licenses/speech-models.txt` |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime/tree/v1.24.4) | MIT | `licenses/onnxruntime-*.txt` |
| [.NET 10 and Windows Forms](https://github.com/dotnet/dotnet) | MIT, some runtime files for Windows under the [.NET Library License](https://github.com/dotnet/core/blob/main/license-information-windows.md) | `licenses/dotnet-*.txt`, `licenses/windows-desktop-LICENSE.txt` |
| [WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2) | BSD-3-Clause | `licenses/webview2-*.txt` |
| [React, Lucide, QRCode.react](app/frontend/package-lock.json) and the fonts | MIT, ISC, OFL-1.1 | `server/app/frontend/dist/assets/licenses.md` |

The source code of each release is the repository at the tag with the same version. [packaging/build.py](packaging/build.py) assembles the program from it.

## Dependencies

See [Python dependencies](app/uv.lock), [web packages](app/frontend/package-lock.json) and [Windows host](app/desktop/packages.lock.json). The NDI runtime, third-party desktop programs and song collections are not part of the repository or the release. Review the licenses of external runtimes and model weights before redistributing any other assembled package. Product names identify compatibility. The respective vendors do not maintain this repository.
