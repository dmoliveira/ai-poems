#!/usr/bin/env python3
"""Build 15 source-reviewed readings from the pinned historical witnesses."""

import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/underrepresented-places-readings.txt"
OUTPUT = ROOT / "content/poems/underrepresented-places-reviewed.json"
READINGS_SHA256 = "a134b6cd5b3ff8f424dae7ee64373300c29745209ab4d3b25fa5c642fa7970c9"

EVIDENCE = {
    "whitewampum00john.pdf":
        "db02f25985170059e872ee5802d3084830f1786e3ee0e375fd634e52147786bf",
    "melgar-poesias-1878.pdf":
        "ab559187f48996c88d78414cc55ff742b3cae1f73cec5baaeb99fae9afb35826",
    "guerrero-crisalidas-1914.pdf":
        "4b6eb7e97893555200c1134a7433990fddd13692b3babafb67bbeb7f7ff01701",
    "durand-rires-1896.djvu":
        "b6cedbdd4e142a48fffa5a7f0bd862238bc8b2d60beb0449a627d272d7864c7b",
    "durand-rires-second-1896.djvu":
        "34ac8fbf60710e19b4fb02b069ca99e6f5ad453a3c2825629eb9dfa03d8b4a1b",
    "vodnik-1806-p3.jpg":
        "37fe9414680eae73824f0c8a008f36d337d3083fb4cb37f17e37baaa04c2162b",
    "vodnik-google-p4.jpg":
        "f1c411a7e6eacfd3e6abb351cf6cf2d8c3b0bf11f8ede4e28f9bcff2aabe37cf",
    "vodnik-google-p5.jpg":
        "d62d03d9aca6264cf48137362f01a8bd977b1811e75a626bcd744da69f8fd5f5",
    "vodnik-google-p6.jpg":
        "64f7908c396d1d9ac4cbbe92144bcdc2808982e61920a4bb0686e0a0f46f0116",
    "vodnik-google-p7.jpg":
        "bfe3f18bbda2fc4ac5d18ca8777c2f77271d497ab042285bf49933e0adbcfe47",
    "vodnik-google-p8.jpg":
        "9bf30315e08e20870651ce86c81301cb5795ba22c272f4c28b490f484befc5b1",
    "vodnik-google-p9.jpg":
        "4855190d8af16271c7c574d888e472f934f1f23dc02ab42f8711b4bd2089dfeb",
}

EDITIONS = {
    "johnson": {
        "author": "E. Pauline Johnson",
        "authorId": "e-pauline-johnson",
        "authorYears": "1861–1913",
        "authorAliases": ["Emily Pauline Johnson", "Pauline Johnson", "Tekahionwake"],
        "country": "Canada",
        "language": "English",
        "lang": "en",
        "year": 1895,
        "era": "19th century",
        "collection": "The White Wampum · 1895",
        "edition": "The White Wampum (1895)",
        "rights": (
            "The 1895 original printing is public domain in the United States; E. Pauline Johnson "
            "died in 1913. Copyright, edition-related and moral rights vary by jurisdiction; check "
            "local law. The scan is linked, not republished. No translation, score or recording is included."
        ),
    },
    "melgar": {
        "author": "Mariano Melgar",
        "authorId": "mariano-melgar",
        "authorYears": "1790–1815",
        "country": "Peru",
        "language": "Spanish",
        "lang": "es",
        "year": 1878,
        "era": "19th century",
        "collection": "Poesías · 1878",
        "edition": "Poesías, published by Manuel Moscoso Melgar (1878)",
        "rights": (
            "The 1878 original printing is public domain in the United States; Mariano Melgar "
            "died in 1815. Copyright, edition-related and moral rights vary by jurisdiction; check "
            "local law. The scan is linked, not republished. No translation, score or recording is included."
        ),
    },
    "guerrero": {
        "author": "Fernando María Guerrero",
        "authorId": "fernando-maria-guerrero",
        "authorYears": "1873–1929",
        "authorAliases": ["Fernando Maria Guerrero"],
        "country": "Philippines",
        "language": "Spanish",
        "lang": "es",
        "year": 1914,
        "era": "20th century",
        "collection": "Crisálidas · 1914",
        "edition": "Crisálidas (1914)",
        "rights": (
            "The 1914 original printing is public domain in the United States; Fernando María "
            "Guerrero died in 1929. Copyright, edition-related and moral rights vary by jurisdiction; "
            "check local law. The scan is linked, not republished. No translation, score or recording is included."
        ),
    },
    "durand": {
        "author": "Oswald Durand",
        "authorId": "oswald-durand",
        "authorYears": "1840–1906",
        "country": "Haiti",
        "language": "French",
        "lang": "fr",
        "year": 1896,
        "era": "19th century",
        "edition": "Rires et pleurs (1896)",
        "rights": (
            "The 1896 original printing is public domain in the United States; Oswald Durand died "
            "in 1906. Copyright, edition-related and moral rights vary by jurisdiction; check local law. "
            "The scan is linked, not republished. No translation, score or recording is included."
        ),
    },
    "vodnik": {
        "author": "Valentin Vodnik",
        "authorId": "valentin-vodnik",
        "authorYears": "1758–1819",
        "country": "Slovenia",
        "language": "Slovenian",
        "lang": "sl",
        "year": 1806,
        "era": "18th century / early 19th century",
        "collection": "Pésme sa pokúshino · 1806",
        "edition": "Pésme sa pokúshino (1806)",
        "rights": (
            "The 1806 original printing is public domain in the United States; Valentin Vodnik "
            "died in 1819. Copyright, edition-related and moral rights vary by jurisdiction; check "
            "local law. The scan is linked, not republished. No translation, score or recording is included."
        ),
    },
}

WORKS = [
    {
        "key": "johnson-ojistoh",
        "edition": "johnson",
        "title": "Ojistoh",
        "form": "Verse",
        "pages": "printed pp. 1–3",
        "sourceTitle": "Internet Archive · The White Wampum (1895), printed pp. 1–3",
        "source": "https://archive.org/details/whitewampum00john/page/n12/mode/1up",
        "stanzas": [5, 6, 12, 6, 6, 8, 8, 8, 11],
        "note": (
            "The poem's closing exclamation retains the name Niyoh; the separate explanatory "
            "footnote on p. 14 is not part of the poem."
        ),
    },
    {
        "key": "johnson-cry-from-an-indian-wife",
        "edition": "johnson",
        "title": "A Cry from an Indian Wife",
        "form": "Verse",
        "pages": "printed pp. 16–18",
        "sourceTitle": "Internet Archive · The White Wampum (1895), printed pp. 16–18",
        "source": "https://archive.org/details/whitewampum00john/page/n27/mode/1up",
        "stanzas": [10, 10, 10, 10, 8, 12],
        "note": "The title and poem begin on p. 16 and the complete reading ends on p. 18.",
    },
    {
        "key": "johnson-song-my-paddle-sings",
        "edition": "johnson",
        "title": "The Song My Paddle Sings",
        "form": "Lyric",
        "pages": "printed pp. 32–34",
        "sourceTitle": "Internet Archive · The White Wampum (1895), printed pp. 32–34",
        "source": "https://archive.org/details/whitewampum00john/page/n43/mode/1up",
        "stanzas": [18, 25, 10],
        "note": "The three printed stanzas continue across pp. 32–34.",
    },
    {
        "key": "melgar-elegia-i",
        "edition": "melgar",
        "title": "Elegía I",
        "form": "Elegy",
        "pages": "printed pp. 73–75",
        "sourceTitle": "Internet Archive · Poesías (1878), printed pp. 73–75",
        "source": "https://archive.org/details/melgar_poesias_1878/page/n78/mode/1up",
        "stanzas": [3] * 20 + [4],
        "note": (
            "The 20 tercets and closing quatrain are retained. The prose historical footnote "
            "beneath the poem on p. 75 is excluded."
        ),
    },
    {
        "key": "melgar-elegia-ii",
        "edition": "melgar",
        "title": "Elegía II",
        "form": "Elegy",
        "pages": "printed pp. 76–78",
        "sourceTitle": "Internet Archive · Poesías (1878), printed pp. 76–78",
        "source": "https://archive.org/details/melgar_poesias_1878/page/n81/mode/1up",
        "stanzas": [3] * 17,
        "note": "The complete poem has 17 printed tercets.",
    },
    {
        "key": "melgar-a-la-soledad",
        "edition": "melgar",
        "title": "A la soledad",
        "form": "Ode",
        "pages": "printed pp. 105–107",
        "sourceTitle": "Internet Archive · Poesías (1878), printed pp. 105–107",
        "source": "https://archive.org/details/melgar_poesias_1878/page/n110/mode/1up",
        "stanzas": [13] * 5,
        "note": (
            "The volume heads the poem “Oda III. A la Soledad.” Its five 13-line stanzas are "
            "retained, including the printed reading “Cuado en paz dulce el corazon reposa!”"
        ),
    },
    {
        "key": "guerrero-mi-patria",
        "edition": "guerrero",
        "title": "Mi Patria",
        "form": "Verse",
        "pages": "printed pp. 15–18",
        "sourceTitle": "Internet Archive · Crisálidas (1914), printed pp. 15–18",
        "source": "https://archive.org/details/acm1386.0001.001.umich.edu/page/n18/mode/1up",
        "stanzas": [10] * 8,
        "note": (
            "The separately headed poem starts on p. 15; p. 14 ends the preceding poem. "
            "The book's printing date does not establish a composition date."
        ),
    },
    {
        "key": "guerrero-la-bandera",
        "edition": "guerrero",
        "title": "La Bandera",
        "form": "Verse",
        "pages": "printed pp. 19–20",
        "sourceTitle": "Internet Archive · Crisálidas (1914), printed pp. 19–20",
        "source": "https://archive.org/details/acm1386.0001.001.umich.edu/page/n22/mode/1up",
        "stanzas": [4] * 10,
        "note": "The complete, separately titled poem ends on p. 20.",
    },
    {
        "key": "guerrero-la-isla-hermana",
        "edition": "guerrero",
        "title": "La Isla Hermana",
        "form": "Verse",
        "pages": "printed pp. 24–26",
        "sourceTitle": "Internet Archive · Crisálidas (1914), printed pp. 24–26",
        "source": "https://archive.org/details/acm1386.0001.001.umich.edu/page/n27/mode/1up",
        "stanzas": [6] * 10,
        "note": "The complete, separately titled poem ends on p. 26.",
    },
    {
        "key": "durand-la-mere-et-l-enfant",
        "edition": "durand",
        "title": "La Mère et l’Enfant",
        "form": "Verse",
        "pages": "printed pp. 37–40",
        "collection": "Rires et pleurs · première partie · 1896",
        "sourceTitle": "Wikimedia Commons · Rires et pleurs, première partie (1896), pp. 37–40",
        "source": (
            "https://commons.wikimedia.org/wiki/File:Durand_-_Rires_et_pleurs,_po%C3%A9sies."
            "_Premi%C3%A8re_partie_-_Po%C3%A8mes,_%C3%A9l%C3%A9gies,_satires,"
            "_odelettes,_1896.djvu?page=59"
        ),
        "stanzas": [4] * 17,
        "note": "The complete poem comprises 17 quatrains.",
    },
    {
        "key": "durand-le-bonheur",
        "edition": "durand",
        "title": "Le Bonheur",
        "form": "Verse",
        "pages": "printed pp. 41–43",
        "collection": "Rires et pleurs · première partie · 1896",
        "sourceTitle": "Wikimedia Commons · Rires et pleurs, première partie (1896), pp. 41–43",
        "source": (
            "https://commons.wikimedia.org/wiki/File:Durand_-_Rires_et_pleurs,_po%C3%A9sies."
            "_Premi%C3%A8re_partie_-_Po%C3%A8mes,_%C3%A9l%C3%A9gies,_satires,"
            "_odelettes,_1896.djvu?page=63"
        ),
        "stanzas": [12] * 4,
        "note": (
            "The dedication “Aux demoiselles G...” is not part of the poem; the complete "
            "reading ends “Puisque l’hymen a su combler vos vœux !”"
        ),
    },
    {
        "key": "durand-choucoune",
        "edition": "durand",
        "title": "Choucoune",
        "language": "Haitian Creole",
        "lang": "ht",
        "pages": "printed pp. 222–224",
        "collection": "Rires et pleurs · seconde partie · 1896",
        "sourceTitle": "Wikimedia Commons · Fleurs des Mornes (1896), printed pp. 222–224",
        "source": (
            "https://commons.wikimedia.org/wiki/File:Durand_-_Rires_et_pleurs,_po%C3%A9sies."
            "_Seconde_partie_-_Fleurs_des_Mornes,_Refrains,_Nos_payses,"
            "_Contes_cr%C3%A9oles,_1896.djvu?page=222"
        ),
        "stanzas": [8, 8, 8, 16, 8, 8],
        "note": (
            "The complete original is preserved in the 1896 printing's Haitian Creole rather "
            "than translated or silently modernized."
        ),
    },
    {
        "key": "vodnik-na-moje-rojake",
        "edition": "vodnik",
        "title": "Na moje Rojáke",
        "form": "Verse",
        "pages": "printed pp. 3–4",
        "sourceTitle": "Google Books · Pésme sa pokúshino (1806), printed pp. 3–4",
        "source": "https://books.google.com/books?id=DlgoAAAAYAAJ&pg=PA3",
        "stanzas": [6, 6, 6],
        "note": "The complete poem has three six-line stanzas.",
    },
    {
        "key": "vodnik-na-sebe",
        "edition": "vodnik",
        "title": "Na sebe",
        "form": "Verse",
        "pages": "printed p. 5",
        "sourceTitle": "Google Books · Pésme sa pokúshino (1806), printed p. 5",
        "source": "https://books.google.com/books?id=DlgoAAAAYAAJ&pg=PA5",
        "stanzas": [4],
        "note": (
            "The four-line poem is complete on p. 5. The separate footnote “Glej podobo "
            "spredi.” is excluded."
        ),
    },
    {
        "key": "vodnik-sadovolni-krajnz",
        "edition": "vodnik",
        "title": "Sadovolni Krajnz",
        "form": "Verse",
        "pages": "printed pp. 6–9",
        "sourceTitle": "Google Books · Pésme sa pokúshino (1806), printed pp. 6–9",
        "source": "https://books.google.com/books?id=DlgoAAAAYAAJ&pg=PA6",
        "stanzas": [8] * 6,
        "note": (
            "The complete poem has six octaves. Long s (ſ) is normalized to s; the 1806 "
            "spelling, wording and verse lines are otherwise retained."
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
        year = edition["year"]
        country = edition["country"]
        context = (
            f"This complete reading follows the separately titled poem on {work['pages']} "
            f"of {edition['edition']}. {work['note']} The printed year identifies the witness, "
            "not a composition date; the associated place is not a claim about where the poem "
            "was written. The transcription was checked against the linked page images; wording "
            "and printed verse lines are retained while spacing, indentation and type-specific "
            "punctuation are normalized. "
            f"{country} is associated through the poet and source edition."
        )
        collection = work.get("collection", edition.get("collection"))
        record = {
            "id": f"underrepresented-places-{work['key']}",
            "title": work["title"],
            "author": edition["author"],
            "authorId": edition["authorId"],
            "authorYears": edition["authorYears"],
            "country": country,
            "language": work.get("language", edition["language"]),
            "lang": work.get("lang", edition["lang"]),
            "direction": "ltr",
            "year": year,
            "yearLabel": f"Printed {year} · composition date not established",
            "era": edition["era"],
            "form": work.get("form", "Verse"),
            "collection": collection,
            "themes": [],
            "mood": "paper",
            "context": context,
            "sourceTitle": work["sourceTitle"],
            "source": work["source"],
            "rights": edition["rights"],
            "text": text,
            "translations": [],
        }
        if "authorAliases" in edition:
            record["authorAliases"] = edition["authorAliases"]
        records.append(record)

    ids = [record["id"] for record in records]
    if len(ids) != len(set(ids)) or len(records) != 15:
        raise ValueError("Expected 15 distinct records")
    countries = {country: sum(record["country"] == country for record in records)
                 for country in ("Canada", "Peru", "Philippines", "Haiti", "Slovenia")}
    if countries != {country: 3 for country in countries}:
        raise ValueError(f"Expected three records for each selected place: {countries}")
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    operation = parser.add_mutually_exclusive_group(required=True)
    operation.add_argument("--check", action="store_true")
    operation.add_argument("--write", action="store_true")
    parser.add_argument(
        "--evidence-dir",
        type=Path,
        help="optional directory containing the reviewed scans and page images",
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
        evidence = "; all witness hashes match" if args.evidence_dir else ""
        print(f"Verified {len(records)} source-reviewed readings{evidence}.")


if __name__ == "__main__":
    main()
