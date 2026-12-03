#!/usr/bin/env python3
"""Reproduce Lampman's complete first-periodical reading from March 1894."""

import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/canada-lampman-1894-readings.txt"
OUTPUT = ROOT / "content/poems/canada-lampman-1894.json"
READINGS_SHA256 = (
    "dceed62118e1259da7ae14d391a78c3a86e7e20522843aa1b929955c190db690"
)
EVIDENCE = {
    "atlantic73bostuoft.pdf":
        "11520c7c7ad2cecc8d148ffe65ab8a0c963b51df9fd4ea1b2d00396fa9e68983"
}
SOURCE = (
    "https://archive.org/download/atlantic73bostuoft/"
    "atlantic73bostuoft.pdf#page=362"
)

COMMON = {
    "author": "Archibald Lampman",
    "authorId": "archibald-lampman",
    "authorYears": "1861–1899",
    "country": "Canada",
    "language": "English",
    "lang": "en",
    "direction": "ltr",
    "year": 1894,
    "yearLabel": "March 1894 publication · composition date not established",
    "era": "19th century",
    "form": "Verse",
    "collection": "The Atlantic Monthly · March 1894",
    "themes": [],
    "mood": "paper",
    "translations": [],
    "rights": (
        "The March 1894 printing is public domain in the United States; Archibald "
        "Lampman died in 1899. Copyright, edition-related and moral rights vary by "
        "jurisdiction; check local law. The scan is linked, not republished; no "
        "translation, score, recording, or modern commentary is included."
    ),
}

WORKS = [
    {
        "key": "the-city-of-the-end-of-things",
        "blocks": [8, 20, 16, 20, 24],
        "id": "recognized-lampman-1894-city-of-end-of-things",
        "title": "The City of the End of Things",
        "searchAliases": ["The City at the End of Things"],
        "sourceTitle": (
            "The Atlantic Monthly · vol. 73, March 1894 · printed pp. 350–352 / "
            "PDF pp. 362–364"
        ),
        "source": SOURCE,
        "contextSourceTitle": "The Canadian Encyclopedia · Poetry in English",
        "contextSource": (
            "https://thecanadianencyclopedia.ca/en/article/poetry-in-english"
        ),
        "context": (
            "The Atlantic heading is “The City of the End of Things”; the complete "
            "88-line poem ends before the separately headed “A Greek Prime Minister: "
            "Charilaos Tricoupis.” The Canadian Encyclopedia names the nightmarish "
            "“City of the End of Things” among Lampman’s best-known poems. Representative "
            "Poetry Online indexes the later title “The City at the End of Things” and "
            "a text from Alcyone (1899)/the 1900 collected poems; that reading has "
            "“leafless tracts,” unlike this first printing’s “dismal tracts.” These "
            "are variants of one work, not separate poems. This reading follows the "
            "March 1894 wording, punctuation and five-stanza structure [8, 20, 16, 20, "
            "24]. The publication date identifies this witness, not a confirmed "
            "composition date. Canada is associated through Lampman, not asserted as "
            "a composition location."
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
        print(f"Wrote {len(records)} historical reading.")
    else:
        if json.loads(OUTPUT.read_text(encoding="utf-8")) != records:
            raise ValueError("Catalogue differs from the reviewed reading")
        print(
            f"Verified {len(records)} historical reading"
            + ("; witness hash matches." if args.evidence_dir else ".")
        )


if __name__ == "__main__":
    main()
