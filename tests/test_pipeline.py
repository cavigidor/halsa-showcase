"""End-to-end and rule tests for the synthetic pipeline."""
import json
import unittest
from datetime import date

from pipeline import params as P
from pipeline.build import CONTROL, control, render, run_refresh
from pipeline.erp_api import AuthRejected, ErpClient, ExtractionFailed, MockErp, month_ranges
from pipeline.metrics import frame, kpis, lifecycle, same_day, winback
from pipeline.operations import ageing, inventory
from pipeline.publish import Generation, refresh
from pipeline.quality import validate
from pipeline.reconcile import reconcile
from pipeline.recommend import group_associations, recommend
from pipeline.sources import from_api, from_excel_row, read_workbook, write_workbook
from pipeline.synth import generate

DATA = generate()


def record(**changes):
    base = {"guid": "L1", "doc_series": "SO", "doc_no": 1, "doc_date": "2026-11-05", "order_account": "C-1",
            "invoice_account": "C-1", "sku": "P1", "qty": 10, "gross": 1000, "discount_1": 100, "discount_2": 50,
            "currency": "TRY", "channel": "Rep", "line_type": "stock", "created_at": "2026-11-05T10:00:00"}
    return {**base, **changes}


def checked(*records):
    return validate([from_api(x) for x in records], {"C-1", "C-2"})


class DatasetTests(unittest.TestCase):
    def test_generation_is_repeatable_and_committed_files_are_current(self):
        script, totals = render(generate())
        self.assertEqual(render(DATA), (script, totals))
        self.assertEqual(CONTROL.read_text(encoding="utf-8"), totals)

    def test_every_reference_resolves(self):
        codes, skus = {c["code"] for c in DATA["customers"]}, {p["sku"] for p in DATA["products"]}
        for _order, _day, code, sku, _qty, _net, _channel in DATA["lines"]:
            self.assertIn(code, codes)
            self.assertIn(sku, skus)
        self.assertEqual(len(codes), len(DATA["customers"]))
        self.assertTrue({x["code"] for x in DATA["crm"]["interactions"]} <= codes)


class ExtractionTests(unittest.TestCase):
    rows = [record(guid=f"L{n}") for n in range(120)]
    span = (date(2026, 11, 1), date(2026, 12, 1))

    def test_pagination_collects_every_row_in_order(self):
        server = MockErp(self.rows)
        self.assertEqual(ErpClient(server).order_lines(*self.span), self.rows)
        self.assertEqual([q["page"] for _, _, q in server.requests], [1, 2, 3])
        self.assertEqual({m for m, _, _ in server.requests}, {"GET"})

    def test_rate_limit_waits_then_continues(self):
        waits = []
        client = ErpClient(MockErp(self.rows, {2: 429}), sleep=waits.append)
        self.assertEqual(len(client.order_lines(*self.span)), 120)
        self.assertIn(30, waits)
        self.assertEqual([x["status"] for x in client.log], [200, 429, 200, 200])

    def test_repeated_rate_limit_gives_up(self):
        with self.assertRaises(ExtractionFailed):
            ErpClient(MockErp(self.rows, {1: 429, 2: 429, 3: 429})).order_lines(*self.span)

    def test_rejected_credentials_stop_at_once(self):
        server = MockErp(self.rows, {2: 401})
        with self.assertRaises(AuthRejected):
            ErpClient(server).order_lines(*self.span)
        self.assertEqual(len(server.requests), 2)

    def test_ranges_are_contiguous(self):
        ranges = month_ranges(date(2026, 1, 15), date(2026, 4, 1))
        self.assertEqual(ranges[0][0], date(2026, 1, 15))
        self.assertEqual(ranges[-1][1], date(2026, 4, 1))
        for (_, end), (start, _) in zip(ranges, ranges[1:]):
            self.assertEqual(end, start)


class ValidationTests(unittest.TestCase):
    def test_net_is_gross_minus_discounts(self):
        self.assertEqual(checked(record()).published[0].net, 850)

    def test_missing_amount_is_held_and_never_zero(self):
        v = checked(record(gross=None), record(guid="L2", discount_2=None))
        self.assertEqual((len(v.published), len(v.held)), (0, 2))
        self.assertTrue(all(x.net is None for x in v.held))

    def test_real_zero_is_published(self):
        self.assertEqual(checked(record(gross=150)).published[0].net, 0)

    def test_exact_repeat_is_removed_but_lookalike_is_kept(self):
        v = checked(record(), record(), record(guid="L2"))
        self.assertEqual((len(v.published), v.duplicates), (2, 1))
        self.assertEqual([(i.kind, i.outcome) for i in v.issues],
                         [("duplicate_record", "corrected"), ("possible_duplicate", "flagged")])

    def test_one_identity_with_two_contents_stops_the_run(self):
        with self.assertRaisesRegex(ValueError, "two different records"):
            checked(record(), record(qty=11))

    def test_customer_identity(self):
        v = checked(record(order_account="", invoice_account="C-2"), record(guid="L2", order_account="C-1 "),
                    record(guid="L3", order_account="C-9"))
        self.assertEqual([x.order_account for x in v.published], ["C-2"])
        self.assertEqual([i.kind for i in v.issues], ["missing_order_account", "ambiguous_customer", "unknown_customer"])

    def test_dates_currency_and_scope(self):
        v = checked(record(doc_date="2026-11-31"), record(guid="L2", currency="EUR"), record(guid="L3", line_type="service"))
        self.assertEqual([i.kind for i in v.issues], ["invalid_date", "foreign_currency"])
        self.assertEqual((v.out_of_scope, len(v.published)), (1, 0))
        self.assertTrue(v.balanced())


class SourceTests(unittest.TestCase):
    def test_workbook_round_trip(self):
        rows = DATA["batch"]["excel"]
        self.assertEqual(read_workbook(write_workbook(rows)), [from_excel_row(x) for x in rows])

    def test_unexpected_layout_is_refused(self):
        from io import BytesIO
        from openpyxl import Workbook
        book, out = Workbook(), BytesIO()
        book.active.append(["Tarih", "Belge No"])
        book.save(out)
        with self.assertRaisesRegex(ValueError, "layout"):
            read_workbook(out.getvalue())

    def test_api_and_excel_agree_after_normalization(self):
        api = from_api(record())
        excel = from_excel_row({"Belge No": "SO-1", "Tarih": "05.11.2026", "Cari Kod": "C-1", "Ürün Kodu": "P1",
                                "Miktar": 10, "Net Tutar": 850, "Kanal": "Rep"})
        self.assertEqual(api.content(), excel.content())

    def test_reconciliation_classes(self):
        api = [from_api(record(guid=str(n), doc_no=n, created_at=c))
               for n, c in ((1, "2026-11-05"), (2, "2026-12-01"), (3, "2026-11-05"), (4, "2026-11-05"))]
        row = {"Tarih": "05.11.2026", "Cari Kod": "C-1", "Ürün Kodu": "P1", "Miktar": 10, "Kanal": "Rep"}
        excel = [from_excel_row({**row, "Belge No": f"SO-{n}", "Net Tutar": a}) for n, a in ((1, 850), (3, 800), (5, 9))]
        got = {x["order_id"]: x["status"] for x in reconcile(api, excel, "2026-11-30T18:00:00")}
        self.assertEqual(got, {"SO-1": "matched", "SO-2": "after_export", "SO-3": "amount_differs", "SO-4": "only_api",
                               "SO-5": "only_excel"})


class RefreshTests(unittest.TestCase):
    def test_every_received_record_is_accounted_for(self):
        before, after, _ = run_refresh(DATA)
        v = after.validation
        self.assertTrue(v.balanced())
        self.assertEqual(len(after.lines), len(before.lines) + len(v.published))
        gain = sum(x[5] for x in after.lines) - sum(x[5] for x in before.lines)
        self.assertEqual(gain, sum(x.net for x in v.published))

    def test_failed_refresh_keeps_the_previous_generation(self):
        current = Generation(P.BASELINE_ASOF, tuple(map(tuple, DATA["lines"])))
        for faults, error in (({2: 401}, AuthRejected), ({3: 500}, ExtractionFailed)):
            with self.assertRaises(error):
                refresh(current, ErpClient(MockErp(DATA["batch"]["api"], faults)), start=date(2026, 11, 1),
                        end=date(2026, 12, 1), asof=P.BATCH_ASOF, customers={c["code"] for c in DATA["customers"]})
        self.assertEqual((current.number, current.asof, len(current.lines)), (1, P.BASELINE_ASOF, len(DATA["lines"])))

    def test_refresh_moves_the_reactivated_customer_out_of_winback(self):
        totals = control(DATA)
        moved = [c for c, s in totals["refreshed"]["outreach"].items()
                 if s == "reactivated" and totals["baseline"]["outreach"].get(c) != "reactivated"]
        self.assertEqual(len(moved), 1)
        self.assertEqual(totals["refreshed"]["segments"]["dormant"], totals["baseline"]["segments"]["dormant"] - 1)


def line(customer, day, sku="A1", net=100_000, qty=1, order=None, channel="Rep"):
    return (order or f"{customer}{day}{sku}", day, customer, sku, qty, net, channel)


def person(code, closed=False):
    return {"code": code, "closed": closed, "invoice": code}


class MetricTests(unittest.TestCase):
    def test_kpis_count_documents_and_keep_returns_signed(self):
        df = frame([line("A", "2026-01-05", net=300, order="1"), line("A", "2026-01-05", "A2", 100, order="1"),
                    line("A", "2026-01-09", net=-50, order="2", channel="B2B"), line("B", "2026-02-01", net=900, order="3")])
        got = kpis(df, date(2026, 1, 1), date(2026, 1, 31))
        self.assertEqual((got["revenue"], got["orders"], got["customers"], got["average_order"]), (350, 1, 1, 350))

    def test_empty_period_has_no_average(self):
        self.assertIsNone(kpis(frame([line("A", "2026-01-05")]), date(2025, 1, 1), date(2025, 2, 1))["average_order"])

    def test_leap_day_comparison(self):
        self.assertEqual(same_day(date(2028, 2, 29), 2027), date(2027, 2, 28))

    def test_lifecycle(self):
        df = frame([line("active", "2024-01-01"), line("active", "2026-10-01"), line("quiet", "2024-01-01"),
                    line("quiet", "2026-02-01"), line("gone", "2025-12-31"), line("new", "2026-06-01"),
                    line("shut", "2026-10-01")])
        people = [person(x, x == "shut") for x in ("active", "quiet", "gone", "new", "shut")]
        self.assertEqual(lifecycle(df, people, date(2026, 10, 31)),
                         {"active": "active", "quiet": "inactive", "gone": "dormant", "new": "new", "shut": "closed"})

    def test_winback_tiers_and_exclusions(self):
        history = {"t1": (2021, 2022, 2023), "t2": (2021, 2022), "t3": (2025,), "old": (2021,), "shut": (2023, 2024, 2025),
                   "back": (2023, 2024, 2025, 2026)}
        df = frame([line(c, f"{y}-05-05", net=160_000) for c, ys in history.items() for y in ys]
                   + [line("small", "2025-05-05", net=61_000)])
        people = [person(c, c == "shut") for c in (*history, "small")]
        self.assertEqual([(w["code"], w["tier"]) for w in winback(df, people, date(2026, 10, 31))],
                         [("t1", 1), ("t2", 2), ("t3", 3)])


class RecommendationTests(unittest.TestCase):
    products = [{"sku": s, "group": g, "status": st} for s, g, st in
                (("A1", "A", "active"), ("A2", "A", "active"), ("A3", "A", "discontinued"), ("B1", "B", "active"),
                 ("B2", "B", "active"), ("C1", "C", "active"))]

    def setUp(self):
        rows = [line(f"k{n}", "2026-05-01", s) for n in range(15) for s in ("A1", "B1")]
        rows += [line(f"o{n}", "2026-05-01", "C1") for n in range(20)]
        rows += [line("lost", "2024-05-01", s, net) for s, net in (("A1", 10), ("A2", 90), ("A3", 500))]
        self.df = frame(rows)
        self.pairs = group_associations(self.df, {p["sku"]: p["group"] for p in self.products}, date(2026, 10, 31))

    def test_association_counts(self):
        pair = next(p for p in self.pairs if p["source"] == "A")
        self.assertEqual((pair["target"], pair["source_buyers"], pair["pair_buyers"], pair["confidence"]), ("B", 15, 15, 1))
        self.assertAlmostEqual(pair["lift"], 35 / 15)

    def test_reorder_skips_unavailable_and_gap_is_never_bought(self):
        stock = {"A1": 5, "A2": 5, "A3": 5, "B1": 0, "B2": 5, "C1": 5}
        got = recommend(self.df, self.products, stock, self.pairs, "lost", date(2026, 10, 31))
        self.assertEqual([x["sku"] for x in got["reorder"]], ["A2", "A1"])
        self.assertEqual(got["skipped"], ["A3"])
        self.assertEqual(got["gaps"], [])                    # the only group-B seller is out of stock
        got = recommend(self.df, self.products, {**stock, "B1": 3}, self.pairs, "lost", date(2026, 10, 31))
        self.assertEqual([(g["sku"], g["source"]) for g in got["gaps"]], [("B1", "A")])


class OperationsTests(unittest.TestCase):
    def test_cover_and_unknown_cover(self):
        products = [{"sku": s, "status": st, "min": 1.5, "max": 6, "cost": 2} for s, st in
                    (("A1", "active"), ("A2", "active"), ("A3", "active"), ("A4", "discontinued"))]
        df = frame([line("c", "2026-05-01", "A1", qty=120), line("c", "2026-05-01", "A2", qty=12)])
        rows = inventory(df, products, {"A1": 10, "A2": 50, "A3": 7, "A4": 1}, date(2026, 10, 31))
        self.assertEqual([(x["status"], x["cover"]) for x in rows],
                         [("reorder", 1), ("excess", 50), ("no_movement", None), ("discontinued", None)])

    def test_age_buckets_keep_credits_apart(self):
        got = ageing([("A", "2026-10-31", 10), ("A", "2026-10-01", 20), ("A", "2026-09-30", 30), ("A", "2026-01-01", 40),
                      ("A", "2026-01-01", -5)], date(2026, 10, 31))["A"]
        self.assertEqual(got, {"0-30": 30, "31-60": 30, "61-90": 0, "90+": 40, "credit": -5})


if __name__ == "__main__":
    unittest.main()
