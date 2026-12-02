#!/usr/bin/env python3
"""Rebuild six source-bounded readings from the 1912 Alma chilena witness."""

import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/chile-pezoa-1912-readings.txt"
POPULAR_READINGS = ROOT / "scripts/sources/chile-pezoa-1912-popular-readings.txt"
ALMA_CHILENA_READINGS = ROOT / "scripts/sources/chile-pezoa-1912-alma-chilena.txt"
OUTPUT = ROOT / "content/poems/chile-pezoa-1912.json"
READINGS_SHA256 = "c958bfb2690c7f4432b526d699e2e2bb4d73b379f70aaa57cfdd16577280a226"
POPULAR_READINGS_SHA256 = "cfaba1b2627239c44000d494859e915b9385b03576afc01cd49478bd2ac79f44"
ALMA_CHILENA_READINGS_SHA256 = "2c00f3a130ec4046368e306a9538d6aaff88a24610ec2c94e0c460b3d509dc04"
WITNESS_SHA256 = "8b51b9c8b506b9c35e73fdbd54fef942b1e1abaf63a37dcbf0c941d5e8008803"

AUTHOR = {
    "author": "Carlos Pezoa Véliz",
    "authorId": "carlos-pezoa-veliz",
    "authorYears": "1879–1908",
    "authorAliases": ["Carlos Pezoa Veliz"],
    "country": "Chile",
    "language": "Spanish",
    "lang": "es",
    "year": 1912,
    "era": "20th century",
    "collection": "Alma chilena · 1912",
    "edition": "Alma chilena (1912)",
    "rights": (
        "The 1912 printing is public domain in the United States; Carlos Pezoa Véliz died "
        "in 1908. This catalogue includes the poems, not the edition's editorial prologue "
        "or epilogue. Copyright, edition-related and moral rights vary by jurisdiction; "
        "check local law. The scan is linked, not republished; no translation, score or "
        "recording is included."
    ),
}

WORKS = [
    {
        "key": "el-perro-vagabundo",
        "title": "El perro vagabundo",
        "pages": "printed pp. 55–56",
        "pdfPages": "52–53",
        "pdfPage": 52,
        "stanzas": [4] * 11,
        "boundary": (
            "The 44-line reading ends on p. 56 before the separately titled "
            "'Al amor de la lumbre' on p. 57."
        ),
        "searchAliases": [],
    },
    {
        "key": "el-pintor-pereza",
        "title": "El pintor Pereza",
        "pages": "printed pp. 60–63",
        "pdfPages": "57–60",
        "pdfPage": 57,
        "stanzas": [4] * 22,
        "boundary": (
            "The 88-line reading has 22 quatrains and ends on p. 63 before the "
            "separately titled 'A Eva' on p. 64."
        ),
        "searchAliases": [],
    },
    {
        "key": "nada",
        "title": "Nada",
        "pages": "printed p. 79",
        "pdfPages": "76",
        "pdfPage": 76,
        "stanzas": [20],
        "boundary": (
            "The 20-line reading is continuous, without stanza breaks, and ends on "
            "p. 79; the next separately titled poem, 'Égloga', appears on p. 81."
        ),
        "searchAliases": [],
    },
    {
        "key": "el-organillo",
        "title": "El organillo",
        "pages": "printed pp. 67–72",
        "pdfPages": "64–69",
        "pdfPage": 64,
        "stanzas": [4] * 35,
        "boundary": (
            "The 140-line reading has 35 quatrains and ends on p. 72 before the "
            "separately titled 'La cita' on p. 73. The dedication 'A Augusto Thomson' "
            "is paratext and is not included in the verse reading."
        ),
        "searchAliases": [],
    },
    {
        "key": "pancho-y-tomas",
        "title": "Pancho y Tomás",
        "pages": "printed pp. 92–102",
        "pdfPages": "88–98",
        "pdfPage": 88,
        "stanzas": [5] * 61,
        "boundary": (
            "The 305-line reading has 61 quintets and ends on p. 102 before the "
            "separately titled 'Bienvenido, padre Otoño' on p. 103."
        ),
        "searchAliases": ["Pancho i Tomás"],
    },
    {
        "key": "alma-chilena",
        "title": "Alma chilena",
        "pages": "printed pp. 122–133",
        "pdfPages": "118–129",
        "pdfPage": 118,
        "stanzas": [5] * 68,
        "boundary": (
            "The 340-line text in this 1912 witness has 68 quintets; this is a complete "
            "transcription of that witness, not a claim to the fullest authorial version. "
            "Nain Nómez (2022), following Silva Castro, describes Montenegro's 1912 text "
            "as incomplete relative to Silva Castro's 75-stanza 1964 text and questions "
            "the authorship of stanza 23; no later text is interpolated. The reading ends "
            "on p. 133; its two in-line footnote markers and explanatory notes are excluded. "
            "It ends before the separately titled 'Tarde en el hospital' on p. 134; that "
            "adjacent poem is not included."
        ),
        "searchAliases": [],
    },
]

READING_SNAPSHOTS = [
    (
        READINGS,
        READINGS_SHA256,
        ["el-perro-vagabundo", "el-pintor-pereza", "nada"],
    ),
    (
        POPULAR_READINGS,
        POPULAR_READINGS_SHA256,
        ["el-organillo", "pancho-y-tomas"],
    ),
    (
        ALMA_CHILENA_READINGS,
        ALMA_CHILENA_READINGS_SHA256,
        ["alma-chilena"],
    ),
]

WITNESS_URL = "https://commons.wikimedia.org/wiki/File:Alma_chilena_-_MC0005178.pdf"
BIOGRAPHY_URL = "https://www.memoriachilena.gob.cl/602/w3-article-567.html"
BIOGRAPHY_TITLE = "Memoria Chilena · Carlos Pezoa Véliz (1879–1908)"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_snapshot(path, expected_hash, expected_keys):
    raw = path.read_bytes()
    if digest(raw) != expected_hash:
        raise ValueError(f"Reviewed reading snapshot changed: {path.name}")
    pieces = re.split(r"(?m)^@@ ([a-z0-9-]+)\n", raw.decode("utf-8"))
    if pieces[0] or len(pieces) != 2 * len(expected_keys) + 1:
        raise ValueError(f"Expected {len(expected_keys)} readings with exact boundaries")
    readings = []
    for index in range(1, len(pieces), 2):
        key, text = pieces[index], pieces[index + 1].strip()
        if any(line != line.strip() for line in text.splitlines()) or "\n\n\n" in text:
            raise ValueError(f"Malformed spacing in {key}")
        readings.append((key, text))
    if [key for key, _ in readings] != expected_keys:
        raise ValueError("Unexpected selection, order, or duplicate reading")
    if len({text for _, text in readings}) != len(readings):
        raise ValueError("Duplicate reading text")
    return dict(readings)


def read_readings():
    readings = {}
    texts = set()
    for path, expected_hash, expected_keys in READING_SNAPSHOTS:
        snapshot = read_snapshot(path, expected_hash, expected_keys)
        if set(readings).intersection(snapshot) or texts.intersection(snapshot.values()):
            raise ValueError("Duplicate reading key or text across snapshots")
        readings.update(snapshot)
        texts.update(snapshot.values())

    if list(readings) != [work["key"] for work in WORKS]:
        raise ValueError("Unexpected combined reading selection or order")
    return readings


def build_records():
    readings = read_readings()
    records = []
    for work in WORKS:
        text = readings[work["key"]]
        stanza_lengths = [len(stanza.splitlines()) for stanza in text.split("\n\n")]
        if stanza_lengths != work["stanzas"]:
            raise ValueError(
                f"Unexpected stanza boundaries for {work['key']}: {stanza_lengths}"
            )
        if not text.strip() or not WITNESS_URL.startswith("https://"):
            raise ValueError(f"Incomplete source or reading: {work['key']}")

        source_url = f"{WITNESS_URL}?page={work['pdfPage']}"
        reading_label = (
            "This complete transcription of the 1912 witness"
            if work["key"] == "alma-chilena"
            else "This complete reading"
        )
        context = (
            f"{reading_label} follows the separately headed poem on {work['pages']} "
            f"of {AUTHOR['edition']}. {work['boundary']} The source catalogue's 1912 date "
            "identifies this witness, not necessarily the composition date. The text retains "
            "the page images' historical wording, spelling, printed verse lines and stanza "
            "boundaries; typeface, indentation and spacing are normalized. Memoria Chilena "
            "identifies Pezoa as a Chilean poet and names these works individually. "
            + (
                "It describes 'Alma chilena' specifically as one of his most accomplished "
                "and cited poems. "
                if work["key"] == "alma-chilena"
                else ""
            )
            + "Chile is an association through the poet, not a claim about where a poem was written."
        )
        records.append({
            "id": f"chile-pezoa-1912-{work['key']}",
            "title": work["title"],
            "author": AUTHOR["author"],
            "authorId": AUTHOR["authorId"],
            "authorYears": AUTHOR["authorYears"],
            "authorAliases": AUTHOR["authorAliases"],
            "country": AUTHOR["country"],
            "language": AUTHOR["language"],
            "lang": AUTHOR["lang"],
            "direction": "ltr",
            "year": AUTHOR["year"],
            "yearLabel": "1912 printing · composition date not established",
            "era": AUTHOR["era"],
            "form": "Verse",
            "collection": AUTHOR["collection"],
            "themes": [],
            "mood": "paper",
            "context": context,
            "sourceTitle": (
                f"Alma chilena · 1912 · {work['pages']} / PDF pp. {work['pdfPages']} · "
                "Wikimedia Commons scan"
            ),
            "source": source_url,
            "contextSourceTitle": BIOGRAPHY_TITLE,
            "contextSource": BIOGRAPHY_URL,
            "rights": AUTHOR["rights"],
            "text": text,
            "translations": [],
            **({"searchAliases": work["searchAliases"]} if work["searchAliases"] else {}),
        })

    ids = [record["id"] for record in records]
    if len(records) != 6 or len(ids) != len(set(ids)):
        raise ValueError("Expected six distinct Pezoa records")
    if any(record["country"] != "Chile" or record["year"] != 1912 for record in records):
        raise ValueError("Unexpected place or witness year")
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    operation = parser.add_mutually_exclusive_group(required=True)
    operation.add_argument("--check", action="store_true")
    operation.add_argument("--write", action="store_true")
    parser.add_argument(
        "--evidence-dir",
        type=Path,
        help="optional directory containing alma-chilena-mc0005178.pdf",
    )
    args = parser.parse_args()

    records = build_records()
    if args.evidence_dir:
        witness = args.evidence_dir / "alma-chilena-mc0005178.pdf"
        if digest(witness.read_bytes()) != WITNESS_SHA256:
            raise ValueError("Reviewed witness changed: alma-chilena-mc0005178.pdf")

    rendered = json.dumps(records, ensure_ascii=False, indent=2) + "\n"
    if args.write:
        OUTPUT.write_text(rendered, encoding="utf-8")
        print(f"Wrote {len(records)} source-reviewed readings.")
    else:
        if OUTPUT.read_text(encoding="utf-8") != rendered:
            raise ValueError("Catalogue differs from the reviewed reading snapshot")
        evidence = "; witness hash matches" if args.evidence_dir else ""
        print(f"Verified {len(records)} source-reviewed readings{evidence}.")


if __name__ == "__main__":
    main()
