#!/usr/bin/env python3
"""Reproduce 20 source-reviewed Antero sonnets from the 1886 first edition."""

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READINGS = ROOT / "scripts/sources/antero-sonetos-1886-readings.txt"
OUTPUT = ROOT / "content/poems/antero-sonetos-1886.json"
READINGS_SHA256 = "b9392b9dc226aa862a33d3615fdb5fd24cd7090a3a97de1aa17e987eafb1b26d"
EVIDENCE = {
    "antero-bnp-1886-purl122.pdf":
        "f7b5408fe0cd4661bc2be9186d4c6cecd7bd76ac58dab163cbff3e29a54964ab",
}

# ID, source heading, printed page, Biblioteca Nacional Digital viewer page.
SELECTION = (
    ("antero-soneto-1886-ignoto-deo", "Ignoto Deo", 3, 50),
    ("antero-soneto-1886-crucifixo-p20", "A um crucifixo", 20, 67),
    ("antero-soneto-1886-amor-vivo", "Amor vivo", 25, 71),
    ("antero-soneto-1886-palacio-da-ventura", "O Palacio da Ventura", 42, 88),
    ("antero-soneto-1886-mors-liberatrix", "Mors liberatrix", 78, 121),
    ("antero-soneto-1886-o-inconsciente", "O Inconsciente", 79, 122),
    ("antero-soneto-1886-mors-amor", "Mors-Amor", 80, 123),
    ("antero-soneto-1886-o-convertido", "O convertido", 86, 129),
    ("antero-soneto-1886-virgem-santissima", "Á Virgem Santissima", 88, 131),
    ("antero-soneto-1886-quia-aeternus", "Quia aeternus", 91, 134),
    ("antero-soneto-1886-no-turbilhao", "No turbilhão", 92, 135),
    ("antero-soneto-1886-nirvana", "Nirvâna", 95, 138),
    ("antero-soneto-1886-consulta", "Consulta", 96, 139),
    ("antero-soneto-1886-evolucao", "Evolução", 102, 143),
    ("antero-soneto-1886-voz-interior", "Voz interior", 113, 154),
    ("antero-soneto-1886-com-os-mortos", "Com os mortos", 116, 157),
    ("antero-soneto-1886-oceano-nox", "Oceano Nox", 117, 158),
    ("antero-soneto-1886-solemnia-verba", "Solemnia Verba", 119, 160),
    ("antero-soneto-1886-o-que-diz-a-morte", "O que diz a Morte", 120, 161),
    ("antero-soneto-1886-na-mao-de-deus", "Na mão de Deus", 121, 162),
)

DISPLAY_TITLES = {
    "antero-soneto-1886-palacio-da-ventura": "O Palácio da Ventura",
    "antero-soneto-1886-virgem-santissima": "À Virgem Santíssima",
    "antero-soneto-1886-nirvana": "Nirvana",
}
BOOK_RECORD = "https://purl.pt/122/8"
RIGHTS = (
    "Biblioteca Nacional Digital marks the 1886 first-edition work public domain and its "
    "content reusable under the Public Domain Mark; Antero de Quental died in 1891. "
    "Copyright and moral rights vary by jurisdiction; check local law. The scan is linked, "
    "not republished. Historical spelling, verse lines and stanza breaks are retained; "
    "type, indentation and punctuation spacing are normalized. Dedications and other "
    "paratext are omitted. Transcription error remains possible; no translation, score "
    "or recording is included."
)


def digest(value):
    return hashlib.sha256(value).hexdigest()


def read_poems():
    source = READINGS.read_text(encoding="utf-8")
    if digest(source.encode("utf-8")) != READINGS_SHA256:
        raise ValueError("Reviewed Antero reading snapshot changed")

    blocks = source.strip().split("\n===\n")
    if len(blocks) != len(SELECTION):
        raise ValueError(f"Expected {len(SELECTION)} readings, found {len(blocks)}")

    poems = {}
    for block, (poem_id, _, _, _) in zip(blocks, SELECTION, strict=True):
        marker, text = block.split("\n", 1)
        if marker != f"## {poem_id}":
            raise ValueError(f"Unexpected reading heading: {marker}")
        text = text.strip()
        stanza_lengths = [len(stanza.splitlines()) for stanza in text.split("\n\n")]
        if stanza_lengths != [4, 4, 3, 3]:
            raise ValueError(f"Unexpected stanza boundaries for {poem_id}: {stanza_lengths}")
        if sum(bool(line.strip()) for line in text.splitlines()) != 14:
            raise ValueError(f"Incomplete sonnet: {poem_id}")
        poems[poem_id] = text

    ids = [item[0] for item in SELECTION]
    if len(ids) != 20 or len(set(ids)) != len(ids):
        raise ValueError("Selection must contain 20 distinct sonnets")
    return poems


def make_records():
    poems = read_poems()
    records = []
    for poem_id, title, page, viewer_page in SELECTION:
        context = (
            f"This complete 14-line sonnet is separately headed on p. {page} of the 1886 "
            "first edition. Its reading was checked against the cited Biblioteca Nacional "
            "Digital page image; historical spelling, verse lines and stanza breaks are "
            "retained, while typography, indentation and punctuation spacing are normalized. "
            "Transcription error remains possible. The printing date does not establish a "
            "composition date or place; Portugal is associated through the poet and edition."
        )
        if poem_id == "antero-soneto-1886-crucifixo-p20":
            context += (
                " The volume also prints a different sonnet with the same heading on p. 63; "
                "this record is the earlier p. 20 poem."
            )
        record = {
            "id": poem_id,
            "title": title,
            "author": "Antero de Quental",
            "authorId": "antero-de-quental",
            "authorYears": "1842–1891",
            "country": "Portugal",
            "language": "Portuguese",
            "lang": "pt",
            "direction": "ltr",
            "year": None,
            "yearLabel": "Printed 1886 · composition date not established",
            "era": "19th century",
            "form": "Sonnet",
            "collection": "Os sonetos completos de Anthero de Quental · 1886",
            "themes": [],
            "mood": "paper",
            "context": context,
            "contextSourceTitle": (
                "Biblioteca Nacional Digital · edition record and public-domain notice"
            ),
            "contextSource": BOOK_RECORD,
            "sourceTitle": (
                f"Biblioteca Nacional Digital · 1886 first edition, p. {page}"
            ),
            "source": f"https://purl.pt/122/7/P{viewer_page}.html",
            "rights": RIGHTS,
            "text": poems[poem_id],
            "translations": [],
        }
        if poem_id in DISPLAY_TITLES:
            record["displayTitle"] = DISPLAY_TITLES[poem_id]
            record["displayTitleLang"] = "pt"
        records.append(record)
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    operation = parser.add_mutually_exclusive_group(required=True)
    operation.add_argument("--check", action="store_true")
    operation.add_argument("--write", action="store_true")
    parser.add_argument(
        "--evidence-dir",
        type=Path,
        help="optional directory containing the reviewed BNP scan PDF",
    )
    args = parser.parse_args()

    records = make_records()
    if args.evidence_dir:
        for filename, expected in EVIDENCE.items():
            if digest((args.evidence_dir / filename).read_bytes()) != expected:
                raise ValueError(f"Reviewed witness changed: {filename}")

    rendered = json.dumps(records, ensure_ascii=False, indent=2) + "\n"
    if args.write:
        OUTPUT.write_text(rendered, encoding="utf-8")
        print(f"Wrote {len(records)} Antero sonnets.")
    else:
        if OUTPUT.read_text(encoding="utf-8") != rendered:
            raise ValueError("Catalogue differs from the reviewed readings")
        witness = "; BNP scan hash matches" if args.evidence_dir else ""
        print(f"Verified {len(records)} Antero sonnets{witness}.")


if __name__ == "__main__":
    main()
