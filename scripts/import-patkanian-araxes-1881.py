#!/usr/bin/env python3
"""Reproduce Raphael Patkanian's 1881 source-reviewed Araxes reading."""

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/patkanian-araxes-1881-readings.txt"
OUTPUT = ROOT / "content/poems/patkanian-araxes-1881.json"
READINGS_SHA256 = "4e1377773ab4334bae9c4b04a8c6503419a79986201129d32915843339bf7a07"

# These hashes identify the consulted Google Books page images and detect drift;
# they do not prove transcription accuracy, authorship, or rights.
EVIDENCE = {
    "patkanian-1881-page20.png":
        "f592600328509b87afb2b3b7be6b2c2ee76b50843340132d82d313e60ebf35d5",
    "patkanian-1881-page21.png":
        "6bdd029851bfc72eb3af4edb00f33312b3c4604436c75de236590fcedbafc260",
    "patkanian-1881-page22.png":
        "b4041420f1fecc147850bc5e2d5d00ed65583c09c0ad48512cb1d177a858f02b",
    "patkanian-1881-page23.png":
        "17c8d796863b007c0387295c126d2795ad8a2585c5d7fde0f4ce294921bd017b",
    "patkanian-1881-page24.png":
        "74d0eb13cdb53793446429a4d2a2c3b880ff7641c22fab0aa6f7250daf1d1945",
}

WORK = {
    "id": "raphael-patkanian-araxes-1881",
    "title": "Արաքսի արտասունքը",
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
    "form": "Lyric",
    "collection": "Gamar-Katipa’s Poems · 1881",
    "themes": [],
    "mood": "paper",
    "sourceTitle": "Գամառ-Քաթիպայի բանաստեղծությունը (1881) · printed pp. 20–24",
    "source": "https://play.google.com/books/reader?id=99QsAQAAMAAJ&pg=PA20",
    "contextSourceTitle": "Art365 (20 Nov. 2025) · early-manuscript report",
    "contextSource": (
        "https://www.art365.am/%D5%BD%D5%B8%D6%82%D5%BD-%D5%AF%D5%A1%D6%80%D5%A4%D5%A1%D5%B6%D6%84/"
        "araqsi-artasuqy"
    ),
    "context": (
        "This reading follows the 1881 printing on pp. 20–24: 24 quatrains, "
        "ending before the ornamental divider on p. 24. The year identifies "
        "this witness, not the poem’s composition. A 2025 report discusses an "
        "earlier handwritten state and variant wording in two quatrains; this "
        "record transcribes the printed page only, including “Ըստրկօրէն կրում "
        "է” and “Ես հայ՝ հայիս կըճանչնամ,” and adds no manuscript-only text. "
        "Armenia is associated through the poet; a composition place is not "
        "established."
    ),
    "rights": (
        "The 1881 printing predates 1931 and Patkanian died in 1892; this "
        "historical text is public domain in the United States. Copyright, "
        "edition-related and moral rights vary by jurisdiction; check local "
        "law. The scan is linked, not republished. No translation, score or "
        "recording is included."
    ),
    "translations": [],
    "searchAliases": [
        "Արաքսի արտասուքը",
        "Մայր Արաքսի ափերով",
        "Tears of the Araxes",
    ],
}

STANZA_LENGTHS = [4] * 24


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build():
    if digest(READINGS) != READINGS_SHA256:
        raise ValueError("Reading snapshot changed")

    lines = READINGS.read_text(encoding="utf-8").splitlines()
    if not lines or lines[0] != "@@ patkanian-araxes-1881":
        raise ValueError("Unexpected reading selection")
    text = "\n".join(lines[1:]).strip()
    stanzas = [stanza.splitlines() for stanza in text.split("\n\n")]
    if [len(stanza) for stanza in stanzas] != STANZA_LENGTHS:
        raise ValueError("Unexpected stanza boundaries")
    if any(not line.strip() for stanza in stanzas for line in stanza):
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
