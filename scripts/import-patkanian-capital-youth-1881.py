#!/usr/bin/env python3
"""Reproduce Patkanian's 1881 source-reviewed Armenian poem."""

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/patkanian-capital-youth-1881-readings.txt"
OUTPUT = ROOT / "content/poems/patkanian-capital-youth-1881.json"
READINGS_SHA256 = "187cd38713f2979f68fee9cca94f1d06d61810953d7f6ab74476a99f6a9b04c9"

# These hashes identify the consulted Google Books page images and detect
# drift; they do not prove transcription accuracy, authorship, or rights.
EVIDENCE = {
    "patkanian-1881-page67.png":
        "28f7960ccb76898d6b50fdc4f7fbd06c1a49af5a18002663ed19d378f1b3467c",
    "patkanian-1881-page68.png":
        "853ba7306a7797ecff464bd3f360d29ad86aa72d618943e9310f9422d34386e5",
    "patkanian-1881-page69.png":
        "b0a6e0db27b092e263034b753a75782d2668a852fe29b691f22aaeb6cd22011a",
}

WORK = {
    "id": "raphael-patkanian-capital-youth-1881",
    "title": "Մայրաքաղաքում կրթած հայ երիտասարդ",
    "author": "Raphael Patkanian",
    "authorAliases": ["Rafael Patkanian", "Rafael Patkanyan", "Gamar-Katipa"],
    "authorOriginal": "Ռափայել Պատկանյան",
    "authorId": "raphael-patkanian",
    "authorYears": "1830–1892",
    "country": "Armenia",
    "language": "Armenian",
    "lang": "hy",
    "direction": "ltr",
    "year": 1881,
    "yearLabel": "Printed 1881 · composition date not established",
    "era": "19th century",
    "form": "Poem",
    "collection": "Gamar-Katipa’s Poems · 1881",
    "themes": [],
    "mood": "paper",
    "sourceTitle": (
        "Գամառ-Քաթիպայի բանաստեղծությունը (1881) · printed pp. 67–68"
    ),
    "source": "https://play.google.com/books/reader?id=99QsAQAAMAAJ&pg=PA67",
    "contextSourceTitle": "Google Books scan · pp. 68–69, continuation and boundary",
    "contextSource": "https://play.google.com/books/reader?id=99QsAQAAMAAJ&pg=PA68",
    "context": (
        "The separately headed poem has 30 continuous verse lines on printed "
        "pp. 67–68. It crosses the page turn without a marked stanza break "
        "and ends before the ornamental divider on p. 68; p. 69 begins a "
        "different, separately headed work. The mixed-script French and "
        "Russian expressions are part of the Armenian reading. The 1881 date "
        "identifies this witness, not the poem’s composition. Armenia is "
        "associated through the poet and edition, not asserted as a "
        "composition location."
    ),
    "rights": (
        "Patkanian died in 1892; this historical text follows an 1881 printing "
        "and is public domain in the United States. Copyright, edition-related "
        "and moral rights vary by jurisdiction; check local law. The scan is "
        "linked, not republished. No English translation, score or recording "
        "is included."
    ),
    "translations": [],
}

LINE_COUNT = 30


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build():
    if digest(READINGS) != READINGS_SHA256:
        raise ValueError("Reading snapshot changed")

    lines = READINGS.read_text(encoding="utf-8").splitlines()
    if not lines or lines[0] != "@@ patkanian-capital-youth-1881":
        raise ValueError("Unexpected reading selection")
    text = "\n".join(lines[1:]).strip()
    verse_lines = text.splitlines()
    if len(verse_lines) != LINE_COUNT:
        raise ValueError(f"Expected {LINE_COUNT} continuous verse lines")
    if any(not line.strip() for line in verse_lines):
        raise ValueError("Unexpected blank verse line")

    return [{**WORK, "text": text}]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    operation = parser.add_mutually_exclusive_group(required=True)
    operation.add_argument("--check", action="store_true")
    operation.add_argument("--write", action="store_true")
    parser.add_argument("--evidence-dir", type=Path)
    args = parser.parse_args()

    records = build()
    if args.evidence_dir:
        for filename, expected in EVIDENCE.items():
            if digest(args.evidence_dir / filename) != expected:
                raise ValueError(f"Witness does not match: {filename}")

    if args.write:
        OUTPUT.write_text(
            json.dumps(records, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"Wrote {len(records)} source-reviewed reading.")
        return

    if json.loads(OUTPUT.read_text(encoding="utf-8")) != records:
        raise ValueError("Catalogue differs from the reviewed reading")
    print("Verified 1 source-reviewed reading.")


if __name__ == "__main__":
    main()
