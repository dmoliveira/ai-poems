#!/usr/bin/env python3
"""Reproduce nine complete Eduardo Pondal readings from the 1886 printing."""

import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/pondal-queixumes-1886-additional-readings.txt"
OUTPUT = ROOT / "content/poems/pondal-queixumes-1886-additional.json"
READINGS_SHA256 = "d26c21e54d8f715265d4066a7fdacc02b90900f96a742a85c892a201dd7afd64"

# This identifies the consulted Internet Archive PDF, not transcription accuracy.
EVIDENCE = {
    "pondal-queixumes-1886-internet-archive.pdf": (
        "7e2e8ad056533e9f71af969e5ca3d0179ee98e4c6a4b131a376f596f383f48b0"
    ),
}
SCAN = (
    "https://archive.org/download/ling-liter-gal-pondal-font-queixumes-dos-pinos-pondal-livro/"
    "LING-Liter-gal-Pondal-Font-QUEIXUMES%20DOS%20PINOS-PONDAL_Livro.pdf"
)
RAG = "https://academia.gal/letras-galegas/1965/eduardo-pondal"
RIGHTS = (
    "The 1886 printing is public domain in the United States; Pondal died in 1917. "
    "Galiciana catalogs this 1886 printing and marks the work public domain. Copyright, "
    "edition-related and moral rights vary by jurisdiction; check local law. "
    "The scan is linked, not republished. No translation or recording is included."
)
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
    "collection": "Queixumes dos pinos · 1886",
    "rights": RIGHTS,
    "themes": [],
    "mood": "paper",
    "contextSourceTitle": "Real Academia Galega · Eduardo Pondal",
    "contextSource": RAG,
}
WORKS = [
    {
        "key": "pol-o-baixo",
        "id": "pondal-queixumes-1886-pol-o-baixo",
        "title": "Pol-o baixo cantando,",
        "printedPages": "pp. 9–10",
        "pdfPages": "PDF pp. 14–15",
        "pdfPage": 14,
        "blocks": [14, 14],
    },
    {
        "key": "pois-eu-aborrezo",
        "id": "pondal-queixumes-1886-pois-eu-aborrezo",
        "title": "E pois eu aborrezo",
        "printedPages": "pp. 11–12",
        "pdfPages": "PDF pp. 16–17",
        "pdfPage": 16,
        "blocks": [10, 12, 10],
    },
    {
        "key": "podes-deter",
        "id": "pondal-queixumes-1886-podes-deter",
        "title": "Podes deter un pouco,",
        "printedPages": "pp. 13–14",
        "pdfPages": "PDF pp. 18–19",
        "pdfPage": 18,
        "blocks": [8, 6, 8, 6, 8, 6],
    },
    {
        "key": "muitas-veces",
        "id": "pondal-queixumes-1886-muitas-veces",
        "title": "Muitas veces nos matos nativos,",
        "printedPages": "pp. 15–16",
        "pdfPages": "PDF pp. 20–21",
        "pdfPage": 20,
        "blocks": [14, 16],
    },
    {
        "key": "que-barba",
        "id": "pondal-queixumes-1886-que-barba",
        "title": "Que barba non cuidada!",
        "printedPages": "pp. 17–18",
        "pdfPages": "PDF pp. 22–23",
        "pdfPage": 22,
        "blocks": [16, 16, 18],
    },
    {
        "key": "morrer-brando-leito",
        "id": "pondal-queixumes-1886-morrer-brando-leito",
        "title": "Morrer en brando leito,",
        "printedPages": "pp. 19–20",
        "pdfPages": "PDF pp. 24–25",
        "pdfPage": 24,
        "blocks": [12, 8, 6, 6],
    },
    {
        "key": "africanas-prayas",
        "id": "pondal-queixumes-1886-africanas-prayas",
        "title": "Das africanas prayas vecinas,",
        "printedPages": "p. 21",
        "pdfPages": "PDF p. 26",
        "pdfPage": 26,
        "blocks": [6, 8],
    },
    {
        "key": "nhaifonte",
        "id": "pondal-queixumes-1886-nhai-fonte",
        "title": "N' hay unha fonte,",
        "printedPages": "pp. 23–24",
        "pdfPages": "PDF pp. 28–29",
        "pdfPage": 28,
        "blocks": [15, 15],
        "boundary": (
            " The scan includes a blank unnumbered leaf immediately before printed p. 23; "
            "the second stanza begins on p. 23 and continues across the page turn without "
            "an added stanza break."
        ),
    },
    {
        "key": "camelle-baixos",
        "id": "pondal-queixumes-1886-camelle-baixos",
        "title": "De Camelle os baixos son,",
        "printedPages": "p. 25",
        "pdfPages": "PDF p. 30",
        "pdfPage": 30,
        "blocks": [8],
        "boundary": (
            " The eight-line stanza ends on p. 25 before a blank p. 26 and the separately "
            "bounded *Ou mazarico que cantas* on p. 27; that existing poem is not repeated."
        ),
    },
]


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
    readings = {}
    for block in blocks:
        key, text = block.split("\n", 1)
        if key in readings:
            raise ValueError(f"Duplicate reading: {key}")
        readings[key] = text.strip()
    if list(readings) != [work["key"] for work in WORKS]:
        raise ValueError("Unexpected reading selection or order")

    records = []
    for work in WORKS:
        text = readings[work["key"]]
        stanza_lengths = [len(stanza.splitlines()) for stanza in text.split("\n\n")]
        if stanza_lengths != work["blocks"]:
            raise ValueError(f"Unexpected reading boundaries: {work['key']}")
        page_note = work.get("boundary", "")
        context = (
            f"The complete, separately bounded lyric occupies {work['printedPages']} "
            f"({work['pdfPages']}) of the scanned 1886 printing. It is untitled in the witness; "
            "the display title is its opening line. Wording, verse lineation and stanza breaks "
            "follow the scan, with typography and spacing normalized."
            f"{page_note} Spain is associated through the poet and edition, not asserted as a "
            "composition location."
        )
        records.append(
            {
                **COMMON,
                "title": work["title"],
                "context": context,
                "sourceTitle": (
                    f"Internet Archive · Queixumes dos pinos · 1886, "
                    f"{work['printedPages']} / {work['pdfPages']}"
                ),
                "source": f"{SCAN}#page={work['pdfPage']}",
                "searchAliases": [],
                "id": work["id"],
                "text": text,
                "translations": [],
            }
        )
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
        OUTPUT.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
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
