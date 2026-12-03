#!/usr/bin/env python3
"""Reproduce three source-reviewed readings from historical printings."""

import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/eguren-liiv-cavalcanti-readings.txt"
OUTPUT = ROOT / "content/poems/source-review-three-poems.json"
READINGS_SHA256 = "8c2f472b3b81f56734a0a9ba39149f23262fc7284db503c459b602c5270d214f"

# These hashes identify the consulted copies and detect drift; they do not prove
# transcription accuracy or establish rights.
EVIDENCE = {
    "simbolicas-eguren-1911.pdf":
        "b62299364002d773ebf80f09062230d4762429f5f808c33a48b5ac2611374a31",
    "liiv-luuletused-1909.pdf":
        "58b1363f6c1fb8dc90bb27d5098bed9dbf37ee01bfa5d04725a66f046efffea8",
    "liiv-luuletused-1910.pdf":
        "5932a767bcc41975e5164b1e93729036f530b9f6c2e9c96c7643938dfe45787d",
    "liiv-methis-article.pdf":
        "19960c182ab14729d99b2ae15f68b9df4c50ba23e107644bbe21041101acb224",
    "cavalcanti-rivalta-1902.pdf":
        "f7053965e2b9cff3a3e959b0aec573f3cd64e04a3259097a0893c62617059385",
}

WORKS = [
    {
        "key": "eguren-los-reyes-rojos",
        "blocks": [3, 3, 3, 3, 3],
        "id": "source-review-eguren-los-reyes-rojos",
        "title": "Los reyes rojos",
        "author": "José María Eguren",
        "authorId": "jose-maria-eguren",
        "authorYears": "1874–1942",
        "country": "Peru",
        "language": "Spanish",
        "lang": "es",
        "direction": "ltr",
        "year": 1911,
        "yearLabel": "Printed 1911 · composition date not established",
        "era": "20th century",
        "form": "Lyric",
        "collection": "Simbólicas · 1911",
        "themes": [],
        "mood": "paper",
        "translations": [],
        "sourceTitle": "Biblioteca Nacional del Perú · Simbólicas (1911), printed p. 32",
        "source": (
            "https://repositoriodigital.bnp.gob.pe/bnp/recursos/2/pdf/"
            "jose-maria-eguren/simbolicas-1911.pdf#page=32"
        ),
        "contextSourceTitle": (
            "Valles Calatrava · “Hacia otra nueva interpretación de Los reyes rojos” · 2011"
        ),
        "contextSource": "https://repositorio.ual.es/handle/10835/15850",
        "context": (
            "This complete 15-line poem is separately headed on printed p. 32 and ends "
            "before “Las Torres” on p. 33. The 1911 witness reads “combaten dos reyes "
            "rojos”; that reading is retained rather than silently changed to “los” in "
            "later editions. Valles Calatrava describes it as one of Eguren’s most famous, "
            "cited, and reinterpreted poems and analyzes its image of two kings. His article "
            "is context, not the transcription source. Wording and the five tercets follow "
            "the scan; spacing and punctuation typography are normalized. Peru is associated "
            "through the poet and edition, not asserted as the place of composition."
        ),
        "rights": (
            "The 1911 printing is public domain in the United States; José María Eguren "
            "died in 1942. Copyright, edition-related and moral rights vary by jurisdiction; "
            "check local law. The scan is linked, not republished. No translation, score or "
            "recording is included."
        ),
    },
    {
        "key": "liiv-ta-lendab-mesipuu-poole",
        "blocks": [8, 8],
        "id": "source-review-liiv-ta-lendab-mesipuu-poole",
        "title": "Ta lendab mesipuu poole",
        "author": "Juhan Liiv",
        "authorId": "juhan-liiv",
        "authorYears": "1864–1913",
        "country": "Estonia",
        "language": "Estonian",
        "lang": "et",
        "direction": "ltr",
        "year": 1909,
        "yearLabel": "Printed 1909 · earlier publication in 1905",
        "era": "20th century",
        "form": "Lyric",
        "collection": "Juhan Liivi luuletused · 1909",
        "themes": [],
        "mood": "paper",
        "translations": [],
        "sourceTitle": "Digar · Juhan Liivi luuletused (1909), printed p. 83",
        "source": "https://www.digar.ee/arhiiv/et/books/13093",
        "contextSourceTitle": (
            "Jüri Talvet · “Mis Noor-Eesti Liivi-kaanonisse ei mahtunud” · Methis"
        ),
        "contextSource": "https://doi.org/10.7592/methis.v1i1-2.475",
        "context": (
            "This complete 16-line witness has two eight-line stanzas on printed p. 83. "
            "Talvet identifies the shorter reading in the 1905 Linda printing and the 1909 "
            "collection, and contrasts it with the substantially expanded 1910 version, "
            "which he judges less successful. This record follows only the 1909 witness. "
            "Its historical spelling and printed lineation are retained; spacing is "
            "normalized. Estonia is associated through Liiv and the Estonian-language "
            "edition, not asserted as the place of composition."
        ),
        "rights": (
            "The 1909 printing is public domain in the United States; Juhan Liiv died in "
            "1913. Copyright, edition-related and moral rights vary by jurisdiction; check "
            "local law. The scan is linked, not republished. No translation, score or "
            "recording is included."
        ),
        "searchAliases": ["Ta lendab mesipuu poole…"],
    },
    {
        "key": "cavalcanti-perchio-non-spero",
        "blocks": [6, 10, 10, 10, 10],
        "id": "source-review-cavalcanti-perchio-non-spero",
        "title": "Perch’ io non spero di tornar già mai",
        "author": "Guido Cavalcanti",
        "authorId": "guido-cavalcanti",
        "authorYears": "c. 1250–1300",
        "authorAliases": ["Guido di Cavalcanti"],
        "country": "Italy",
        "language": "Italian",
        "lang": "it",
        "direction": "ltr",
        "year": 1902,
        "yearLabel": "Printed 1902 · composition date not established",
        "era": "13th century",
        "form": "Ballata",
        "collection": "Le rime · 1902 (ed. Ercole Rivalta)",
        "themes": [],
        "mood": "paper",
        "translations": [],
        "sourceTitle": (
            "Le rime (1902) · printed pp. 184–185 / PDF pp. 198–199 · Internet Archive"
        ),
        "source": (
            "https://archive.org/details/lerimecura00cavauoft/page/n197/mode/1up"
        ),
        "contextSourceTitle": "Treccani · “Perch’i’ no spero”",
        "contextSource": (
            "https://www.treccani.it/magazine/strumenti/una_poesia_al_giorno/"
            "03_17_Cavalcanti_Guido.html"
        ),
        "context": (
            "The 1902 edition separately heads this complete 46-line work “Ballata” "
            "across printed pp. 184–185: a six-line ripresa followed by four ten-line "
            "stanzas. The first line supplies the display title. Treccani calls it one "
            "of Cavalcanti’s most famous and refined compositions and discusses its "
            "metrical and rhythmic design; its modern transcription is not the source "
            "of this reading. The wording follows Rivalta’s historical edition, not an "
            "autograph; apostrophe and dash typography are normalized. Italy is "
            "associated through the poet and edition, not asserted as the place of "
            "composition."
        ),
        "rights": (
            "The 1902 edition is public domain in the United States; Guido Cavalcanti "
            "died in 1300. Copyright, edition-related and moral rights vary by "
            "jurisdiction; check local law. The scan is linked, not republished. The "
            "edition’s notes are not included; no translation, score or recording is "
            "included."
        ),
        "searchAliases": [
            "Perch’i’ no spero di tornar giammai",
            "Perch’io non spero di tornar giammai",
            "Ballatetta",
        ],
    },
]


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build():
    if digest(READINGS) != READINGS_SHA256:
        raise ValueError("Reading snapshot changed")
    sections = [
        block.strip()
        for block in re.split(r"(?m)^## ", READINGS.read_text(encoding="utf-8"))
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
        blocks = [block.splitlines() for block in text.split("\n\n")]
        if [len(block) for block in blocks] != work["blocks"]:
            raise ValueError(f"Unexpected stanza boundaries: {work['key']}")
        if sum(bool(line) for line in text.splitlines()) != sum(work["blocks"]):
            raise ValueError(f"Unexpected line count: {work['key']}")
        record = {
            key: value
            for key, value in work.items()
            if key not in {"key", "blocks"}
        }
        record["text"] = text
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
        print(f"Wrote {len(records)} source-reviewed readings.")
    else:
        if json.loads(OUTPUT.read_text(encoding="utf-8")) != records:
            raise ValueError("Catalogue differs from the reviewed readings")
        message = f"Verified {len(records)} source-reviewed readings"
        print(message + ("; witness hashes match." if args.evidence_dir else "."))


if __name__ == "__main__":
    main()
