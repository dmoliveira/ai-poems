"""Offline reading, boundary and evidence checks for Crapsey's 1922 poem."""

import contextlib
import hashlib
import io
import json
import runpy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
MODULE = runpy.run_path(
    str(ROOT / "scripts/import-crapsey-november-night-1922.py")
)
BUILD = MODULE["build"]


def digest(data):
    return hashlib.sha256(data).hexdigest()


class CrapseyNovemberNightImporterTests(unittest.TestCase):
    def test_record_preserves_the_complete_five_line_witness(self):
        records = BUILD()
        self.assertEqual(len(records), 1)
        poem = records[0]
        lines = poem["text"].splitlines()

        self.assertEqual(len(lines), 5)
        self.assertEqual(
            poem["text"],
            "Listen . . .\n"
            "With faint dry sound,\n"
            "Like steps of passing ghosts,\n"
            "The leaves, frost-crisp'd, break from the trees\n"
            "And fall.",
        )
        self.assertEqual(poem["year"], 1922)
        self.assertIn("composition date not established", poem["yearLabel"])
        self.assertIn("Release", poem["context"])
        self.assertEqual(poem["translations"], [])

    def test_tampered_reading_snapshot_is_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            snapshot = Path(temporary) / "readings.txt"
            snapshot.write_text(
                "@@ adelaide-crapsey-november-night-1922\nchanged\n",
                encoding="utf-8",
            )
            with (
                patch.dict(BUILD.__globals__, {"READINGS": snapshot}),
                self.assertRaisesRegex(ValueError, "Reading snapshot changed"),
            ):
                BUILD()

    def test_check_mode_verifies_catalogue_and_optional_page_images(self):
        records = BUILD()
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            output = directory / "poem.json"
            output.write_text(
                json.dumps(records, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            evidence = {}
            for name in MODULE["EVIDENCE"]:
                contents = f"fixture for {name}".encode()
                (directory / name).write_bytes(contents)
                evidence[name] = digest(contents)

            settings = {"OUTPUT": output, "EVIDENCE": evidence}
            arguments = [
                "import-crapsey-november-night-1922.py",
                "--check",
                "--evidence-dir",
                str(directory),
            ]
            with (
                patch.dict(MODULE["main"].__globals__, settings),
                patch("sys.argv", arguments),
                contextlib.redirect_stdout(io.StringIO()),
            ):
                MODULE["main"]()

                output.write_text("[]\n", encoding="utf-8")
                with self.assertRaisesRegex(ValueError, "Catalogue differs"):
                    MODULE["main"]()

                output.write_text(
                    json.dumps(records, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8",
                )
                first_image = directory / next(iter(evidence))
                first_image.write_bytes(b"changed fixture")
                with self.assertRaisesRegex(ValueError, "Witness does not match"):
                    MODULE["main"]()


if __name__ == "__main__":
    unittest.main()
