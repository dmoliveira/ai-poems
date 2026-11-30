#!/usr/bin/env python3
"""Reproduce Eduardo Pondal's six-line reading from the 1886 printing."""

import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/pondal-queixumes-1886-readings.txt"
OUTPUT = ROOT / "content/poems/pondal-queixumes-1886.json"
READINGS_SHA256 = "5933709465fbeea480925fe793ad533de7b74e6caaa850d82de04a3af112ad13"

# This identifies the consulted BNE scan, not the accuracy of the transcription.
EVIDENCE = {
    "pondal-queixumes-1886.pdf": "35e1240647015c7e556c712375583f0cc22071c9f9c97fccf9b6ec3656086e1a",
}
SCAN = (
    "https://archive.org/download/ling-liter-gal-pondal-font-queixumes-dos-pinos-pondal-livro/"
    "LING-Liter-gal-Pondal-Font-QUEIXUMES%20DOS%20PINOS-PONDAL_Livro.pdf"
)
RAG = "https://academia.gal/letras-galegas/1965/eduardo-pondal"
RIGHTS = (
    "The 1886 printing is public domain in the United States; Pondal died in 1917. "
    "Copyright, edition-related and moral rights vary by jurisdiction; check local law. "
    "The scan is linked, not republished. No translation or recording is included."
)
WORK = {
    "title": "Ou mazarico que cantas,",
    "collection": "Queixumes dos pinos · 1886",
    "context": (
        "The BNE scan of the 1886 printing shows the complete six-line lyric on printed p. 27 / "
        "PDF p. 29, in a four-line stanza followed by a couplet. The display title is its opening "
        "line. This is a single-witness transcription: wording, verse lineation and stanza break "
        "follow the BNE witness, with only typography and spacing normalized. The linked Internet "
        "Archive PDF is a separate scan of the same printing (PDF p. 32). Spain is an associated "
        "country, not a composition-location claim."
    ),
    "sourceTitle": "Internet Archive · Queixumes dos pinos · 1886, p. 27 / PDF p. 32",
    "source": SCAN + "#page=32",
    "contextSourceTitle": "Real Academia Galega · Eduardo Pondal",
    "contextSource": RAG,
    "searchAliases": [],
    "blocks": [4, 2],
}
COMMON = {
    "author": "Eduardo Pondal",
    "authorId": "eduardo-pondal",
    "authorYears": "1835–1917",
    "country": "Spain",
    "language": "Galician",
    "lang": "gl",
    "direction": "ltr",
    "year": 1886,
    "yearLabel": "1886 printing · not necessarily composition date",
    "era": "19th century",
    "form": "Lyric",
    "rights": RIGHTS,
    "themes": [],
    "mood": "paper",
}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build():
    if digest(READINGS) != READINGS_SHA256:
        raise ValueError("Reading snapshot changed")
    blocks = [
        block.strip()
        for block in re.split(r"(?m)^## ", READINGS.read_text(encoding="utf-8"))
        if block.strip()
    ]
    if len(blocks) != 1:
        raise ValueError("Unexpected reading selection or order")
    key, text = blocks[0].split("\n", 1)
    if key != "mazarico":
        raise ValueError("Unexpected reading selection or order")
    text = text.strip()
    if [len(stanza.splitlines()) for stanza in text.split("\n\n")] != WORK["blocks"]:
        raise ValueError("Unexpected reading boundaries")
    record = {
        **COMMON,
        **{field: value for field, value in WORK.items() if field != "blocks"},
        "id": "pondal-queixumes-1886-mazarico",
        "collection": WORK["collection"],
        "yearLabel": COMMON["yearLabel"],
        "text": text,
        "translations": [],
    }
    return [record]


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
            json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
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
