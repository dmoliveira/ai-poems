#!/usr/bin/env python3
"""Reproduce three complete Lampman readings from the 1888 first collection."""

import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/canada-lampman-1888-readings.txt"
OUTPUT = ROOT / "content/poems/canada-lampman-1888.json"
READINGS_SHA256 = "1604dae1d77ba200b3e7aa7f420b3297d4fd9f42a9e9c441d79438e80784b5cc"
EVIDENCE = {
    "amongmilletother00lampuoft.pdf":
        "37f5cfb848518843a6cae642e6f3152fd8afef4c5672aea8acddd88c6be8615d"
}
SOURCE = (
    "https://archive.org/download/amongmilletother00lampuoft/"
    "amongmilletother00lampuoft.pdf#page="
)

COMMON = {
    "author": "Archibald Lampman",
    "authorId": "archibald-lampman",
    "authorYears": "1861–1899",
    "country": "Canada",
    "language": "English",
    "lang": "en",
    "direction": "ltr",
    "year": 1888,
    "yearLabel": "1888 printing · composition date not established",
    "era": "19th century",
    "form": "Verse",
    "collection": "Among the Millet and Other Poems · 1888",
    "themes": [],
    "mood": "paper",
    "translations": [],
    "rights": (
        "The 1888 printing is public domain in the United States; Archibald Lampman "
        "died in 1899. Copyright, edition-related and moral rights vary by jurisdiction; "
        "check local law. The scan is linked, not republished; no translation, score or "
        "recording is included."
    ),
}

WORKS = [
    {
        "key": "the-frogs",
        "blocks": [1, 8, 6] * 5,
        "id": "recognized-lampman-1888-frogs",
        "title": "The Frogs",
        "sourceTitle": (
            "Among the Millet and Other Poems · 1888 · printed pp. 6–9 / "
            "PDF pp. 22–25"
        ),
        "source": SOURCE + "22",
        "contextSourceTitle": "Representative Poetry Online · The Frogs",
        "contextSource": "https://rpo.library.utoronto.ca/content/frogs",
        "context": (
            "The 1888 witness marks five numbered sections, each with an eight-line "
            "stanza followed by a six-line stanza. The running head “An Impression” "
            "above the final six lines on printed p. 9 does not begin the next poem: "
            "those lines complete section V, before the separately titled “An Impression” "
            "below. Representative Poetry Online indexes this poem individually and "
            "also cites the 1888 volume; this reading follows the scanned 1888 wording "
            "and lineation. The printing year identifies this witness, not necessarily "
            "composition. Canada is associated through Lampman, not asserted as a place "
            "of composition. Roman numerals are printed section labels, not verse lines."
        ),
    },
    {
        "key": "heat",
        "blocks": [4] * 12,
        "id": "recognized-lampman-1888-heat",
        "title": "Heat",
        "sourceTitle": (
            "Among the Millet and Other Poems · 1888 · printed pp. 12–13 / "
            "PDF pp. 28–29"
        ),
        "source": SOURCE + "28",
        "contextSourceTitle": "Representative Poetry Online · Heat",
        "contextSource": "https://rpo.library.utoronto.ca/content/heat",
        "context": (
            "This complete, separately headed poem occupies printed pp. 12–13 and "
            "ends before “Among the Timothy” on p. 14. Representative Poetry Online "
            "indexes “Heat” individually and cites the 1888 volume; this reading follows "
            "the scanned 1888 wording, spelling, punctuation and twelve quatrains. The "
            "printing year identifies this witness, not necessarily composition. Canada "
            "is associated through Lampman, not asserted as a place of composition."
        ),
    },
    {
        "key": "morning-on-the-lievres",
        "blocks": [9, 16, 19],
        "id": "recognized-lampman-1888-morning-on-the-lievres",
        "title": "Morning on the Lièvres",
        "searchAliases": ["Morning on the Lièvre"],
        "sourceTitle": (
            "Among the Millet and Other Poems · 1888 · printed pp. 21–22 / "
            "PDF pp. 37–38"
        ),
        "source": SOURCE + "37",
        "contextSourceTitle": "Representative Poetry Online · Morning on the Lièvre",
        "contextSource": "https://rpo.library.utoronto.ca/content/morning-lievre",
        "context": (
            "The 1888 heading reads “Morning on the Lièvres” (plural); Representative "
            "Poetry Online indexes the same poem under the singular “Morning on the "
            "Lièvre,” supplied here as a search alias, not a separate work. The complete "
            "44-line reading spans printed pp. 21–22 and ends “Just ahead,” before the "
            "separately titled “In October” on p. 23. The page turn within the second "
            "stanza does not create a stanza break. This text follows "
            "the scanned 1888 wording and lineation, not the later online transcription. "
            "The printing year identifies this witness, not necessarily composition. "
            "Canada is associated through Lampman, not asserted as a place of composition."
        ),
    },
]


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build():
    if digest(READINGS) != READINGS_SHA256:
        raise ValueError("Reading snapshot changed")
    sections = [
        block.strip()
        for block in re.split(r"(?m)^@@ ", READINGS.read_text(encoding="utf-8"))
        if block.strip()
    ]
    readings = {}
    for section in sections:
        key, text = section.split("\n", 1)
        if key in readings:
            raise ValueError(f"Duplicate reading: {key}")
        readings[key] = text.strip()
    if list(readings) != [work["key"] for work in WORKS]:
        raise ValueError("Unexpected reading selection or order")

    records = []
    for work in WORKS:
        text = readings[work["key"]]
        if [len(block.splitlines()) for block in text.split("\n\n")] != work["blocks"]:
            raise ValueError(f"Unexpected reading boundaries: {work['key']}")
        record = {
            **COMMON,
            **{key: value for key, value in work.items() if key not in {"key", "blocks"}},
            "text": text,
        }
        records.append(record)
    return records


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
        print(f"Wrote {len(records)} historical readings.")
    else:
        if json.loads(OUTPUT.read_text(encoding="utf-8")) != records:
            raise ValueError("Catalogue differs from the reviewed readings")
        print(
            f"Verified {len(records)} historical readings"
            + ("; witness hash matches." if args.evidence_dir else ".")
        )


if __name__ == "__main__":
    main()
