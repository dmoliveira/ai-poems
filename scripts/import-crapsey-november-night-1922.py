#!/usr/bin/env python3
"""Reproduce Crapsey's 1922 source-reviewed cinquain."""

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/crapsey-november-night-1922-readings.txt"
OUTPUT = ROOT / "content/poems/adelaide-crapsey-november-night-1922.json"
READINGS_SHA256 = "68121318beecd4795bf47b2da092350ef956b7cca70802c4f1feee3fbe050316"

# These hashes identify the consulted page images and detect drift; they do
# not prove transcription accuracy, authorship, or rights.
EVIDENCE = {
    "crapsey-verse-page-n34.jpg":
        "1e5db61e3132df13d5912c0cef8bcffce0af8093d88b26a653b5c3e4ce0aaaf2",
    "crapsey-verse-page-n35.jpg":
        "883a0099145212eec46bd6e2113779c7612b384cb2e42a9821b3da56f29b94dd",
}

WORK = {
    "id": "adelaide-crapsey-november-night-1922",
    "title": "November Night",
    "author": "Adelaide Crapsey",
    "authorId": "adelaide-crapsey",
    "authorYears": "1878–1914",
    "country": "United States",
    "language": "English",
    "lang": "en",
    "direction": "ltr",
    "year": 1922,
    "yearLabel": "Printed 1922 · composition date not established",
    "era": "20th century",
    "form": "Cinquain",
    "collection": "Verse · 1922",
    "themes": ["Nature", "Quiet"],
    "mood": "nature",
    "sourceTitle": "Verse (New York: Alfred A. Knopf, 1922) · printed p. 31",
    "source": "https://archive.org/details/verse00crap/page/n34/mode/1up",
    "contextSourceTitle": "Verse (1922) · printed p. 32 (boundary)",
    "contextSource": "https://archive.org/details/verse00crap/page/n35/mode/1up",
    "context": (
        "This five-line cinquain asks the reader to listen as frost-crisp "
        "leaves break from the trees and fall like the steps of passing "
        "ghosts. The 1922 printing places it on p. 31; p. 32 begins the "
        "separate poem “Release.” The year identifies this witness, not the "
        "poem’s composition date."
    ),
    "rights": (
        "Crapsey died in 1914; this 1922 printing is public domain in the "
        "United States. Copyright, edition-related and moral rights vary by "
        "jurisdiction; check local law. The scan is linked, not republished. "
        "No translation, score or recording is included."
    ),
    "translations": [],
}

LINE_COUNT = 5


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build():
    if digest(READINGS) != READINGS_SHA256:
        raise ValueError("Reading snapshot changed")

    lines = READINGS.read_text(encoding="utf-8").splitlines()
    if not lines or lines[0] != "@@ adelaide-crapsey-november-night-1922":
        raise ValueError("Unexpected reading selection")
    text = "\n".join(lines[1:]).strip()
    verse_lines = text.splitlines()
    if len(verse_lines) != LINE_COUNT:
        raise ValueError(f"Expected {LINE_COUNT} verse lines")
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
