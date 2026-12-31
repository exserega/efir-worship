# Sources and redistribution

Efir · Windows worship presentation software

Copyright © 2026 Efir contributors

You may redistribute and modify the original Efir code under version 3 only of the GNU General Public License as published by the Free Software Foundation. Efir is distributed without any warranty, including the implied warranties of merchantability and fitness for a particular purpose. See [LICENSE](LICENSE) for the full terms.

SPDX-License-Identifier: GPL-3.0-only

Third-party dependencies, texts, trademarks and imported user content retain their own terms.

## Included Bible editions

| Edition | Data in this release | Source |
| --- | --- | --- |
| Синодальный перевод | 66 books, 31,169 verses | [eBible.org RUSSYN, public domain](https://ebible.org/russyn/copyright.htm) |
| World English Bible Updated | 66 books, 31,098 nonempty entries | [eBible.org ENGWEBP, public domain](https://ebible.org/engwebp/copyright.htm) |

The [English VPL file](https://ebible.org/Scriptures/engwebp_vpl.zip) contains five empty rows at Luke 17:36, Acts 8:37, Acts 15:34, Acts 24:7 and Romans 16:25. These were skipped without renumbering or filling gaps from another edition. World English Bible is a trademark of eBible.org. Preserve the text if using that name. The two editions are indexed separately.

## Dependencies

See [Python dependencies](app/uv.lock), [web packages](app/frontend/package-lock.json), [Windows host](app/desktop/packages.lock.json) and [optional speech dependencies](app/asr/pilot-win-cpu.txt). The web build collects font notices into `assets/font-licenses.txt`. Model weights, third-party desktop programs, SDK binaries and private song collections are not distributed in the source repository. Review the licenses of external runtimes and model weights before redistributing any assembled package. Product names identify compatibility. The respective vendors do not maintain this repository.
