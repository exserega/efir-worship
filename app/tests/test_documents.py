import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGES = [*ROOT.glob("*.md"), *(ROOT / "docs").glob("*.md")]
OWN = "https://github.com/exserega/efir-worship/blob/main/"


def anchors(page):
    """GitHub turns a heading into an anchor: lower case, no punctuation, hyphens for spaces."""
    headings = re.findall(r"^#+ (.+)$", page.read_text(encoding="utf-8"), re.M)
    return {re.sub(r"[^\w\- ]", "", heading.strip().lower()).replace(" ", "-") for heading in headings}


class DocumentTests(unittest.TestCase):
    def test_links_inside_the_repository_lead_somewhere(self):
        broken = []
        for page in PAGES:
            for link in re.findall(r"\]\(([^)\s]+)\)", page.read_text(encoding="utf-8")):
                inside = link.startswith(OWN)
                if not inside and re.match(r"[a-z]+:", link):
                    continue
                path, _, anchor = link.removeprefix(OWN).partition("#")
                target = (ROOT if inside else page.parent) / path if path else page
                if not target.exists() or anchor and anchor not in anchors(target):
                    broken.append(f"{page.name}: {link}")
        self.assertEqual([], broken)

    def test_release_notes_have_links_that_work_on_the_release_page(self):
        """GitHub shows the notes outside the repository, where a relative link leads nowhere."""
        latest = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8").split("\n## ")[1]
        self.assertEqual([], re.findall(r"\]\((?!https://)[^)]*\)", latest))


if __name__ == "__main__":
    unittest.main()
