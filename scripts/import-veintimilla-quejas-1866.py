#!/usr/bin/env python3
"""Reproduce Dolores Veintimilla's 1866 source-reviewed reading of Quejas."""

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/veintimilla-quejas-1866-readings.txt"
OUTPUT = ROOT / "content/poems/veintimilla-quejas-1866.json"
READINGS_SHA256 = "7d0fe4cc2eb19ab08bf753afddbcd2e271a480a68ff9c0e6da30753777d55fcf"

# These hashes identify the consulted page images and detect drift; they do not
# prove transcription accuracy or establish rights.
EVIDENCE = {
    "lira-ecu-1866-title.jpg":
        "1c9bd23705b76c884db9d3cd3c3e9d50ddb7810a3a3197224f3182ef3814f3d7",
    "lira-ecu-1866-page38.jpg":
        "eaa650f49abb594593d885b94d5a8eaf275bda4f7be08c3616ba01002d6c93ad",
    "lira-ecu-1866-page39.jpg":
        "d07fcab4d6e75fbf25f7b850d1701decfb687d8a35bbafda8ed81abf89085c55",
    "producciones-literarias-1908-page9.jpg":
        "fcdd6d1f4c05cbb3d482830b2d10d49718654a2a7d9e7c58fd5c600a2a7f567d",
    "producciones-literarias-1908-page10.jpg":
        "a27ebc3c5a67110c50afb78c7bd85047225feca8a5072faa63c7e8d23ba449ff",
}

WORK = {
    "id": "dolores-veintimilla-quejas-1866",
    "title": "¡Quejas!",
    "author": "Dolores Veintimilla",
    "authorAliases": ["Dolores Veintimilla de Galindo"],
    "authorId": "dolores-veintimilla",
    "authorYears": "1829–1857",
    "country": "Ecuador",
    "language": "Spanish",
    "lang": "es",
    "direction": "ltr",
    "year": 1866,
    "yearLabel": "Printed 1866 · composition date not established",
    "era": "19th century",
    "form": "Lyric",
    "collection": "Lira ecuatoriana · 1866",
    "themes": [],
    "mood": "paper",
    "sourceTitle": "Lira ecuatoriana (1866) · scan pages 54–55 · printed pp. 38–39",
    "source": "https://es.wikisource.org/wiki/P%C3%A1gina:Lira_ecuatoriana.djvu/54",
    "contextSourceTitle": (
        "Producciones literarias (1908) · printed pp. 9–10 · comparison only"
    ),
    "contextSource": (
        "https://archive.org/details/producciones-literarias-dolores-veintimilla/"
        "page/n8/mode/1up"
    ),
    "context": (
        "Vicente Emilio Molestina's Lira ecuatoriana places “¡Quejas!” under "
        "Dolores Veintimilla de Galindo on printed pp. 38–39, in four eight-line "
        "stanzas. The anthology documents the poem's appearance by 1866; its "
        "composition date and any earlier printing are not established. The 1908 "
        "Producciones literarias reading on pp. 9–10 is comparison evidence only: "
        "it has “aprisionada” where this witness reads “apasionada” and “olvidaba” "
        "where this witness reads “olvidara.” The texts are not blended. Historical "
        "spellings, including “i” for “y,” are retained. Ecuador is associated "
        "through the poet and edition, not asserted as the place of composition."
    ),
    "rights": (
        "The 1866 original printing is public domain in the United States. "
        "Copyright, edition-related and moral rights vary by jurisdiction; check "
        "local law. The scan is linked, not republished. No translation, score or "
        "recording is included."
    ),
    "translations": [],
    "searchAliases": ["Quejas"],
}

STANZA_LENGTHS = [8, 8, 8, 8]


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build():
    if digest(READINGS) != READINGS_SHA256:
        raise ValueError("Reading snapshot changed")

    lines = READINGS.read_text(encoding="utf-8").splitlines()
    if not lines or lines[0] != "@@ veintimilla-quejas-1866":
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
