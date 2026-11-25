"""Synthetic-only tests for the portfolio examples."""

from datetime import date
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from openpyxl import Workbook

from examples.b2b_matching import classify_customer
from examples.customer_analysis import Period, compare_customers
from examples.data_validation import SaleLine, read_sales


HEADERS = ("customer_code", "order_id", "order_date", "net_minor")
DAY = date(2025, 1, 8)


class ExcelImportTests(unittest.TestCase):
    def workbook(self, *rows, headers=HEADERS, title="Sales") -> Path:
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        path = Path(directory.name) / "synthetic.xlsx"
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = title
        sheet.append(headers)
        for row in rows:
            sheet.append(row)
        workbook.save(path)
        workbook.close()
        return path

    def test_text_codes_signed_numbers_and_provenance(self):
        path = self.workbook(
            ("0017", "D01", DAY, -1200),
            (None, None, None, None),
            ("0017", "D02", DAY, 0),
        )
        result = read_sales(path)
        self.assertEqual(result.lines, (
            SaleLine("0017", "D01", DAY, -1200),
            SaleLine("0017", "D02", DAY, 0),
        ))
        self.assertEqual(result.source_rows, (2, 4))
        self.assertEqual(result.source_name, "synthetic.xlsx")
        self.assertEqual(result.source_sha256, sha256(path.read_bytes()).hexdigest())
        self.assertFalse(result.issues)

    def test_missing_sheet(self):
        with self.assertRaisesRegex(ValueError, "Missing Sales worksheet"):
            read_sales(self.workbook(title="Other"))

    def test_wrong_headers(self):
        with self.assertRaisesRegex(ValueError, "headers"):
            read_sales(self.workbook(headers=HEADERS[::-1]))

    def test_invalid_rows_are_reported_in_file_order(self):
        result = read_sales(self.workbook(
            (17, "D01", DAY, 1200),
            ("0017", "", DAY, 1200),
            ("0017", "D03", "not a date", 1200),
            ("0017", "D04", DAY, None),
            ("0017", "D05", DAY, "=10+2"),
        ))
        self.assertEqual(result.lines, ())
        self.assertEqual([issue.row for issue in result.issues], [2, 3, 4, 5, 6])
        self.assertIn("literal cells", result.issues[-1].message)


class CustomerComparisonTests(unittest.TestCase):
    previous = Period(date(2025, 1, 1), date(2025, 4, 1))
    current = Period(date(2025, 4, 1), date(2025, 7, 1))

    def compare(self, *lines):
        return compare_customers(lines, self.previous, self.current)

    def test_document_counts_and_period_boundaries(self):
        result, = self.compare(
            SaleLine("DEMO-A", "D01", DAY, 1000),
            SaleLine("DEMO-A", "D02", self.current.start, 900),
            SaleLine("DEMO-A", "D02", self.current.start, 600),
            SaleLine("DEMO-A", "D03", self.current.end, 5000),
        )
        self.assertEqual(result.current_net_minor, 1500)
        self.assertEqual(result.current_orders, 1)
        self.assertEqual(result.current_average_minor, 1500)
        self.assertAlmostEqual(result.change_fraction, 0.5)

    def test_win_back_and_unavailable_averages(self):
        lapsed, new = self.compare(
            SaleLine("DEMO-A", "D01", DAY, 1000),
            SaleLine("DEMO-B", "D02", self.current.start, 500),
        )
        self.assertTrue(lapsed.win_back_candidate)
        self.assertIsNone(lapsed.current_average_minor)
        self.assertEqual(lapsed.change_fraction, -1)
        self.assertFalse(new.win_back_candidate)
        self.assertIsNone(new.change_fraction)

    def test_overlapping_windows(self):
        with self.assertRaisesRegex(ValueError, "non-overlapping"):
            compare_customers([], self.previous, self.previous)

    def test_empty_dataset(self):
        self.assertEqual(self.compare(), [])


class B2BMatchingTests(unittest.TestCase):
    def test_exact_match_and_unknown_channel(self):
        result = classify_customer("0017", {"0017"}, has_b2b_orders=None)
        self.assertEqual(result.registration, "registered")
        self.assertIn("unavailable", result.explanation)

    def test_no_registration_export(self):
        self.assertEqual(classify_customer(
            "0017", None, has_b2b_orders=True
        ).registration, "unknown")

    def test_whitespace_only_match(self):
        self.assertEqual(classify_customer(
            "0017", {"0017 "}, has_b2b_orders=False
        ).registration, "review")

    def test_invoice_only_match(self):
        result = classify_customer(
            "0017", {"0020"}, invoice_account_code="0020", has_b2b_orders=False
        )
        self.assertEqual(result.registration, "review")
        self.assertIn("invoice", result.explanation)

    def test_b2b_purchase_without_registration(self):
        self.assertEqual(classify_customer(
            "0017", set(), has_b2b_orders=True
        ).registration, "review")

    def test_missing_exact_code_does_not_strip_leading_zeros(self):
        self.assertEqual(classify_customer(
            "0017", {"17"}, has_b2b_orders=False
        ).registration, "not_on_list")

    def test_unknown_channel_without_exact_registration(self):
        self.assertEqual(classify_customer(
            "0017", set(), has_b2b_orders=None
        ).registration, "review")
