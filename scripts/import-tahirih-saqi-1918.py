#!/usr/bin/env python3
"""Reproduce Browne's 1918 Persian saqi-nama reading attributed to Tahirih."""

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READING = ROOT / "scripts/sources/tahirih-saqi-1918.txt"
OUTPUT = ROOT / "content/poems/tahirih-saqi-1918.json"
READING_SHA256 = "cdcdc6a723d6468bf539a4f91a39cf9abe129486637a4de03da24bbe63341ced"
EVIDENCE = {
    "browne-materials-babi-religion-1918.pdf": (
        "3cc366523a102fdb8e46e1677ab489995e094e4b7e3b63c30ed933fdade8f864"
    )
}
SOURCE = (
    "https://bahai-library.com/pdf/b/"
    "browne_materials_babi_religion_microsoft.pdf"
)
CONTEXT_SOURCE = (
    "https://poets.iranicaonline.org/article/"
    "celestial-crossings-literary-reception-of-tahirih-qurrat-al-"
    "%CA%BFayn-in-the-indian-subcontinent/"
)


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build():
    if sha256(READING) != READING_SHA256:
        raise ValueError("Reviewed Persian reading changed")
    text = READING.read_text(encoding="utf-8").strip()
    blocks = text.split("\n\n")
    line_counts = [len(block.splitlines()) for block in blocks]
    if len(blocks) != 57 or line_counts != [2] * 57:
        raise ValueError("Unexpected poem boundary or couplet layout")
    if not text.startswith("بیا ساقیا ده یکی جام می\n"):
        raise ValueError("Unexpected opening line")
    if not text.endswith("فنایم اگر بخش خود هستیم"):
        raise ValueError("Unexpected printed ending")

    return [{
        "id": "tahirih-saqi-nama-1918",
        "title": "بیا ساقیا ده یکی جام می",
        "titleLang": "fa",
        "author": "Táhirih",
        "authorOriginal": "طاهره",
        "authorId": "tahirih",
        "authorAliases": [
            "Qurratu'l-ʿAyn",
            "Qurrat al-ʿAyn",
            "Fatimah Baraghani",
        ],
        "uncertainAttribution": True,
        "authorYears": "1814 or 1817–1852 · birth year disputed",
        "country": "Iran",
        "language": "Persian",
        "lang": "fa",
        "direction": "rtl",
        "year": 1918,
        "yearLabel": "1918 printing · composition date unknown",
        "era": "Date uncertain",
        "form": "Mathnawi (Saqi-nama)",
        "collection": "Materials for the Study of the Babi Religion · 1918",
        "themes": [],
        "mood": "paper",
        "context": (
            "This Persian mathnawi, of the saqi-nama kind, begins on printed "
            "p. 344 and continues through p. 347 of Browne's 1918 edition; "
            "the opening line supplies the display title. Browne says Shaykh "
            "Ahmad Rúhí gave him one manuscript in 1892 and attributed both "
            "the poem and the manuscript's handwriting to Táhirih. Browne "
            "could not guarantee either claim, though he was inclined to "
            "credit them; neither the authorship nor the alleged autograph "
            "is established here. Browne said he knew of no other copy, so "
            "this follows one printed witness and is not a critical text. "
            "The p. 344 note records ‘مرا مدار = ندارم’ beside the printed "
            "‘پریشان مدارم’; that main reading is retained. Browne's "
            "numbered prose footnotes are not verse. Bracketed ‘[و]’ follows "
            "the edition. Spacing, punctuation, and vowel marks are "
            "normalized. The poem ends with the two printed hemistichs on "
            "p. 347. A 2026 reception study discusses a different attributed "
            "ghazal quoted by Iqbal, not this saqi-nama, so no "
            "broad-circulation claim is made for this poem. The 1918 date "
            "identifies the printing, not composition; Iran is an associated "
            "place, not a documented composition location."
        ),
        "sourceTitle": (
            "E. G. Browne · Materials for the Study of the Babi Religion "
            "(1918) · attribution p. 343; poem pp. 344–347"
        ),
        "source": f"{SOURCE}#page=394",
        "contextSourceTitle": (
            "Aqsa Ijaz and Sara Molaie · Celestial Crossings (2026)"
        ),
        "contextSource": CONTEXT_SOURCE,
        "rights": (
            "The Persian text follows the 1918 printing, public domain in "
            "the United States. The scan is linked, not republished. No "
            "modern translation is included. Copyright and moral rights "
            "vary by jurisdiction; check local law."
        ),
        "text": text,
        "translations": [],
    }]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    operation = parser.add_mutually_exclusive_group(required=True)
    operation.add_argument("--check", action="store_true")
    operation.add_argument("--write", action="store_true")
    parser.add_argument("--evidence-dir", type=Path)
    args = parser.parse_args()

    records = build()
    if args.evidence_dir:
        for name, expected in EVIDENCE.items():
            if sha256(args.evidence_dir / name) != expected:
                raise ValueError(f"Historical PDF does not match: {name}")
    if args.write:
        OUTPUT.write_text(
            json.dumps(records, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"Wrote {len(records)} reading.")
    else:
        if json.loads(OUTPUT.read_text(encoding="utf-8")) != records:
            raise ValueError("Catalogue differs from the reviewed reading")
        suffix = (
            "; the historical PDF hash matches."
            if args.evidence_dir
            else "."
        )
        print(f"Verified {len(records)} reading{suffix}")


if __name__ == "__main__":
    main()
