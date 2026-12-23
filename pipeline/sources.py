"""Two sources, one shape: API records and Excel exports become the same normalized order line."""
from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime
from io import BytesIO

from openpyxl import Workbook, load_workbook

EXCEL_COLUMNS = ("Belge No", "Tarih", "Cari Kod", "Ürün Kodu", "Miktar", "Net Tutar", "Kanal")


@dataclass(frozen=True)
class OrderLine:
    order_id: str
    day: str | None                 # ISO date; None when the source value is not a real date
    order_account: str              # exactly as received: never trimmed, never case-folded
    invoice_account: str
    sku: str
    qty: int
    net: int | None                 # None means unknown. It is never replaced by zero.
    currency: str
    channel: str
    kind: str                       # "stock" lines are in scope; service lines are not
    guid: str | None                # line identity; the Excel export has none
    created_at: str | None
    source: str

    def content(self):
        return (self.order_id, self.day, self.order_account, self.sku, self.qty, self.net, self.currency)

    def as_dict(self):
        return asdict(self)


def _day(text, pattern):
    try:
        return datetime.strptime(str(text)[:10], pattern).date().isoformat()
    except ValueError:
        return None


def from_api(record: dict) -> OrderLine:
    parts = (record["gross"], record["discount_1"], record["discount_2"])
    net = None if any(x is None for x in parts) else parts[0] - parts[1] - parts[2]
    return OrderLine(f"{record['doc_series']}-{record['doc_no']}", _day(record["doc_date"], "%Y-%m-%d"),
                     record["order_account"], record["invoice_account"], record["sku"], record["qty"], net,
                     record["currency"], record["channel"], record["line_type"], record["guid"], record["created_at"],
                     "ERP API")


def from_excel_row(row: dict) -> OrderLine:
    return OrderLine(row["Belge No"], _day(row["Tarih"], "%d.%m.%Y"), row["Cari Kod"], row["Cari Kod"],
                     row["Ürün Kodu"], row["Miktar"], row["Net Tutar"], "TRY", row["Kanal"], "stock", None, None,
                     "Excel export")


def write_workbook(rows: list[dict]) -> bytes:
    """A synthetic export with the expected layout (used by the tests and the round-trip example)."""
    book = Workbook()
    book.active.append(EXCEL_COLUMNS)
    for row in rows:
        book.active.append([row[c] for c in EXCEL_COLUMNS])
    out = BytesIO()
    book.save(out)
    return out.getvalue()


def read_workbook(payload: bytes) -> list[OrderLine]:
    """Refuse an unexpected layout outright rather than guess which column is which."""
    book = load_workbook(BytesIO(payload), read_only=True, data_only=True)
    try:
        rows = book.worksheets[0].iter_rows(values_only=True)
        if tuple(next(rows, ())) != EXCEL_COLUMNS:
            raise ValueError("Unexpected export layout: check the report template before importing")
        return [from_excel_row(dict(zip(EXCEL_COLUMNS, row))) for row in rows if any(v is not None for v in row)]
    finally:
        book.close()
