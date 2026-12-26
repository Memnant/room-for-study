"""Exercise the actual sheet reader with copies of the fictional workbook."""
from pathlib import Path
import sys
import tempfile
import unittest
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "skill"))
from room import inspect_book

SAMPLE = ROOT / "sample" / "study-week.xlsx"
TAG = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def write_copy(path, sheet, reference, content):
    target = f"xl/worksheets/sheet{sheet}.xml"
    with ZipFile(SAMPLE) as source, ZipFile(path, "w", ZIP_DEFLATED) as dest:
        for name in source.namelist():
            b = source.read(name)
            if name == target:
                root = ET.fromstring(b)
                row = root.find(f".//{TAG}row[@r='{reference[1:]}']")
                cell = row.find(f"{TAG}c[@r='{reference}']")
                if cell is None:
                    cell = ET.SubElement(row, TAG+"c", r=reference)
                cell.clear()
                cell.attrib.update(r=reference, t="str")
                ET.SubElement(cell, TAG+"v").text = content
                if reference == "B14":
                    for col in "CDEFG":
                        row.find(f"{TAG}c[@r='{col}14']").set("s", "15")
                b = ET.tostring(root, encoding="utf-8")
            dest.writestr(name, b)


class TemplateTests(unittest.TestCase):
    def test_baseline(self):
        self.assertEqual(inspect_book(SAMPLE)["slots"], 80)

    def test_extended_grid(self):
        # Reject extra headers on either tab instead of silently publishing a partial week.
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "extra.xlsx"
            for sheet in [1, 2]:
                for ref, value in [("B14", "17:00–18:00"), ("H5", "46396")]:
                    with self.subTest(sheet=sheet, ref=ref):
                        write_copy(path, sheet, ref, value)
                        with self.assertRaisesRegex(ValueError, ref):
                            inspect_book(path)

    def test_note_after_legend_is_not_a_grid_extension(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "note.xlsx"
            write_copy(path, 1, "D19", "核实原表")
            self.assertEqual(inspect_book(path)["slots"], 80)


if __name__ == "__main__":
    unittest.main(verbosity=2)
