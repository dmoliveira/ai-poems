#!/usr/bin/env python3
"""Build nine source-reviewed readings from three pinned historical witnesses."""

import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/underrepresented-places-venezuela-wales-czechia-readings.txt"
OUTPUT = ROOT / "content/poems/underrepresented-places-venezuela-wales-czechia.json"
READINGS_SHA256 = "dbd9a06869a8caa8deed424634ee4d98d5aca5184b2d86a8c3e080639f79f590"

# These hashes identify the consulted copies and detect drift; they do not prove
# transcription accuracy, exclude every variant, or settle rights.
EVIDENCE = {
    "bello-1883.pdf":
        "4a895c8bf6d33c405fba26f1c8ede69a00801062c9ee341007663747b4788a7b",
    "davies-1911.pdf":
        "6d6f05c9caa07196720c7ae03ff2e2143cdcc8c1a1b78c4bd1f97463bacc851d",
    "neruda-1873.pdf":
        "6783c8e2023f93f7fb49f65c7fc1ba5db0c022bfe3836bcb60dbafe7d3b4318a",
}

EDITIONS = {
    "bello": {
        "author": "Andrés Bello",
        "authorId": "andres-bello",
        "authorYears": "1781–1865",
        "authorAliases": ["Andres Bello", "Andrés Bello López"],
        "country": "Venezuela",
        "language": "Spanish",
        "lang": "es",
        "year": 1883,
        "era": "19th century",
        "collection": "Obras completas · vol. III, Poesías · 1883",
        "edition": "Obras completas, vol. III: Poesías (1883)",
        "rights": (
            "The 1883 original printing is public domain in the United States; Andrés Bello "
            "died in 1865. Copyright, edition-related and moral rights vary by jurisdiction; "
            "check local law. The scan is linked, not republished. No translation, score or "
            "recording is included."
        ),
    },
    "davies": {
        "author": "W. H. Davies",
        "authorId": "w-h-davies",
        "authorYears": "1871–1940",
        "authorAliases": ["William Henry Davies", "William H Davies"],
        "country": "Wales",
        "language": "English",
        "lang": "en",
        "year": 1911,
        "era": "20th century",
        "collection": "Songs of Joy and Others · 1911",
        "edition": "Songs of Joy and Others (1911)",
        "rights": (
            "The 1911 original printing is public domain in the United States; W. H. Davies "
            "died in 1940. Copyright, edition-related and moral rights vary by jurisdiction; "
            "check local law. The scan is linked, not republished. No translation, score or "
            "recording is included."
        ),
    },
    "neruda": {
        "author": "Jan Neruda",
        "authorId": "jan-neruda",
        "authorYears": "1834–1891",
        "authorAliases": [],
        "country": "Czechia",
        "language": "Czech",
        "lang": "cs",
        "year": 1873,
        "era": "19th century",
        "collection": "Knihy veršů · 1873",
        "edition": "Knihy veršů (1873)",
        "rights": (
            "The 1873 original printing is public domain in the United States; Jan Neruda "
            "died in 1891. Copyright, edition-related and moral rights vary by jurisdiction; "
            "check local law. The scan is linked, not republished. No translation, score or "
            "recording is included."
        ),
    },
}

WORKS = [
    {
        "key": "bello-el-anauco",
        "edition": "bello",
        "title": "El Anauco",
        "form": "Lyric",
        "pages": "printed pp. 1–2",
        "sourceTitle": "Obras completas · vol. III, Poesías · 1883 · pp. 1–2 · Internet Archive facsimile",
        "source": "https://archive.org/details/andres-bello-obras-completas-tomo-3-poesias/page/n3/mode/1up",
        "stanzas": [12, 18, 24],
        "searchAliases": ["El Anauco"],
        "note": (
            "The complete 54-line reading continues across the page turn and ends on p. 2. "
            "Bello's historical spellings, including i for y and j in forms such as márjen "
            "and estijios, are retained."
        ),
    },
    {
        "key": "bello-a-un-saman",
        "edition": "bello",
        "title": "A un Saman",
        "form": "Verse",
        "pages": "printed pp. 28–29",
        "sourceTitle": "Obras completas · vol. III, Poesías · 1883 · pp. 28–29 · Internet Archive facsimile",
        "source": "https://archive.org/details/andres-bello-obras-completas-tomo-3-poesias/page/n30/mode/1up",
        "stanzas": [4, 8, 8, 8, 6, 8, 8, 4, 8],
        "searchAliases": ["A un Samán"],
        "note": (
            "The complete 62-line reading continues across the page turn and ends before "
            "the separately titled poem 'A la nave' on p. 30. The source's historical spelling "
            "and accents are retained."
        ),
    },
    {
        "key": "bello-victoria-bailen",
        "edition": "bello",
        "title": "A la victoria de Bailen",
        "form": "Sonnet",
        "pages": "printed p. 35",
        "sourceTitle": "Obras completas · vol. III, Poesías · 1883 · p. 35 · Internet Archive facsimile",
        "source": "https://archive.org/details/andres-bello-obras-completas-tomo-3-poesias/page/n37/mode/1up",
        "stanzas": [4, 4, 3, 3],
        "searchAliases": ["A la victoria de Bailén", "Victoria de Bailén"],
        "note": (
            "This complete 14-line sonnet ends on p. 35. The separately headed 'Recuerdo' "
            "begins on p. 36 and is not part of this reading."
        ),
    },
    {
        "key": "davies-the-example",
        "edition": "davies",
        "title": "The Example",
        "form": "Lyric",
        "pages": "printed p. 11",
        "sourceTitle": "Songs of Joy and Others · 1911 · p. 11 · Internet Archive facsimile",
        "source": "https://archive.org/details/songsofjoyothers00davi/page/n17/mode/1up",
        "stanzas": [6, 6],
        "searchAliases": ["A Butterfly"],
        "note": (
            "The complete 12-line poem occupies p. 11 and ends before the separately titled "
            "'In May' on p. 12. The scan's small capitals and indentation are normalized."
        ),
    },
    {
        "key": "davies-in-may",
        "edition": "davies",
        "title": "In May",
        "form": "Lyric",
        "pages": "printed pp. 12–13",
        "sourceTitle": "Songs of Joy and Others · 1911 · pp. 12–13 · Internet Archive facsimile",
        "source": "https://archive.org/details/songsofjoyothers00davi/page/n18/mode/1up",
        "stanzas": [24],
        "searchAliases": [],
        "note": (
            "The complete 24-line poem runs from p. 12 to p. 13. The page turn falls within "
            "the closing continuous passage; no stanza break is inferred there."
        ),
    },
    {
        "key": "davies-the-flood",
        "edition": "davies",
        "title": "The Flood",
        "form": "Lyric",
        "pages": "printed p. 14",
        "sourceTitle": "Songs of Joy and Others · 1911 · p. 14 · Internet Archive facsimile",
        "source": "https://archive.org/details/songsofjoyothers00davi/page/n22/mode/1up",
        "stanzas": [6, 6, 6],
        "searchAliases": [],
        "note": (
            "The complete 18-line poem occupies p. 14 and ends before 'Leisure' on p. 15; "
            "'Leisure' is not included in this batch."
        ),
    },
    {
        "key": "neruda-dedova-misa",
        "edition": "neruda",
        "title": "Dědova mísa",
        "form": "Lyric",
        "pages": "printed pp. 96–97",
        "sourceTitle": "Knihy veršů · 1873 · pp. 96–97 · Internet Archive facsimile",
        "source": "https://archive.org/details/knihyverodjanan00nerugoog/page/n101/mode/1up",
        "stanzas": [4, 4, 4, 4, 4],
        "searchAliases": ["Dedova misa"],
        "note": (
            "The complete 20-line poem ends on p. 97 before the separately titled 'Otrhánek'. "
            "The printed forms 'svadlé' and 'Hlele' are retained rather than silently regularized; "
            "quotation-mark typography is normalized."
        ),
    },
    {
        "key": "neruda-vsim-jsem-byl-rad",
        "edition": "neruda",
        "title": "Vším jsem byl rád!",
        "form": "Lyric",
        "pages": "printed pp. 187–190",
        "sourceTitle": "Knihy veršů · 1873 · pp. 187–190 · Internet Archive facsimile",
        "source": "https://archive.org/details/knihyverodjanan00nerugoog/page/n192/mode/1up",
        "stanzas": [8] * 8,
        "searchAliases": ["Vsim jsem byl rad"],
        "note": (
            "The complete 64-line poem comprises eight octaves across pp. 187–190. The source "
            "readings 'rmut' and 'začniž' are retained."
        ),
    },
    {
        "key": "neruda-nasel-jsem-se",
        "edition": "neruda",
        "title": "Našel jsem se!",
        "form": "Lyric",
        "pages": "printed pp. 198–199",
        "sourceTitle": "Knihy veršů · 1873 · pp. 198–199 · Internet Archive facsimile",
        "source": "https://archive.org/details/knihyverodjanan00nerugoog/page/n203/mode/1up",
        "stanzas": [7] * 5,
        "yearLabel": "1873 printing · witness caption “Za zimy 1871”",
        "searchAliases": ["Nasel jsem se"],
        "note": (
            "The complete 35-line poem comprises five septets and ends on p. 199 before the "
            "separately headed 'Lístky „Hřbitovního kvítí“'. The printed parenthetical "
            "'(Za zimy 1871)' is retained as a witness caption, not treated as the 1873 "
            "collection's publication year. Printed readings including 'přesněn ráj' and "
            "'trapné u nevoli' are not silently corrected."
        ),
    },
]


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_readings():
    raw = READINGS.read_bytes()
    if digest(raw) != READINGS_SHA256:
        raise ValueError("Reviewed reading snapshot changed")
    pieces = re.split(r"(?m)^@@ ([a-z0-9-]+)\n", raw.decode("utf-8"))
    if pieces[0] or len(pieces) != 2 * len(WORKS) + 1:
        raise ValueError(f"Expected {len(WORKS)} readings with exact boundaries")
    readings = []
    for index in range(1, len(pieces), 2):
        key, text = pieces[index], pieces[index + 1].strip()
        if any(line != line.strip() for line in text.splitlines()) or "\n\n\n" in text:
            raise ValueError(f"Malformed spacing in {key}")
        readings.append((key, text))
    if [key for key, _ in readings] != [work["key"] for work in WORKS]:
        raise ValueError("Unexpected selection, order, or duplicate reading")
    if len({text for _, text in readings}) != len(readings):
        raise ValueError("Duplicate reading text")
    return dict(readings)


def build_records():
    readings = read_readings()
    records = []
    for work in WORKS:
        edition = EDITIONS[work["edition"]]
        text = readings[work["key"]]
        stanza_lengths = [len(stanza.splitlines()) for stanza in text.split("\n\n")]
        if stanza_lengths != work["stanzas"]:
            raise ValueError(
                f"Unexpected stanza boundaries for {work['key']}: {stanza_lengths}"
            )
        if not text.strip() or not work["source"].startswith("https://"):
            raise ValueError(f"Incomplete source or reading: {work['key']}")
        country = edition["country"]
        year = edition["year"]
        context = (
            f"This complete reading follows the separately titled poem on {work['pages']} "
            f"of {edition['edition']}. {work['note']} The printed year identifies the witness, "
            "not necessarily the composition date; the associated place is not a claim about "
            "where the poem was written. The transcription was checked against the linked page "
            "images; wording and printed verse lines are retained while typeface, indentation, "
            "spacing and punctuation typography are normalized. "
            f"{country} is associated through the poet and source edition."
        )
        record = {
            "id": f"underrepresented-places-vwc-{work['key']}",
            "title": work["title"],
            "author": edition["author"],
            "authorId": edition["authorId"],
            "authorYears": edition["authorYears"],
            "country": country,
            "language": edition["language"],
            "lang": edition["lang"],
            "direction": "ltr",
            "year": year,
            "yearLabel": work.get(
                "yearLabel", f"{year} printing · composition date not established"
            ),
            "era": edition["era"],
            "form": work["form"],
            "collection": edition["collection"],
            "themes": [],
            "mood": "paper",
            "context": context,
            "sourceTitle": work["sourceTitle"],
            "source": work["source"],
            "rights": edition["rights"],
            "text": text,
            "translations": [],
        }
        if edition["authorAliases"]:
            record["authorAliases"] = edition["authorAliases"]
        if work["searchAliases"]:
            record["searchAliases"] = work["searchAliases"]
        records.append(record)

    ids = [record["id"] for record in records]
    if len(ids) != len(set(ids)) or len(records) != 9:
        raise ValueError("Expected nine distinct records")
    places = {country: sum(record["country"] == country for record in records)
              for country in ("Venezuela", "Wales", "Czechia")}
    if places != {country: 3 for country in places}:
        raise ValueError(f"Expected three records for each selected place: {places}")
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    operation = parser.add_mutually_exclusive_group(required=True)
    operation.add_argument("--check", action="store_true")
    operation.add_argument("--write", action="store_true")
    parser.add_argument(
        "--evidence-dir",
        type=Path,
        help="optional directory containing the three reviewed full scans",
    )
    args = parser.parse_args()

    records = build_records()
    if args.evidence_dir:
        for filename, expected in EVIDENCE.items():
            if digest((args.evidence_dir / filename).read_bytes()) != expected:
                raise ValueError(f"Reviewed witness changed: {filename}")

    rendered = json.dumps(records, ensure_ascii=False, indent=2) + "\n"
    if args.write:
        OUTPUT.write_text(rendered, encoding="utf-8")
        print(f"Wrote {len(records)} source-reviewed readings.")
    else:
        if OUTPUT.read_text(encoding="utf-8") != rendered:
            raise ValueError("Catalogue differs from the reviewed reading snapshot")
        evidence = "; all three witness hashes match" if args.evidence_dir else ""
        print(f"Verified {len(records)} source-reviewed readings{evidence}.")


if __name__ == "__main__":
    main()
