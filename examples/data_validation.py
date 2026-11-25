"""Adapted illustration of read-only Excel ingestion with row-level provenance."""

from dataclasses import dataclass
from datetime import date, datetime
from hashlib import sha256
from io import BytesIO
from pathlib import Path

from openpyxl import load_workbook


@dataclass(frozen=True)
class SaleLine:
    customer_code: str
    order_id: str
    order_date: date
    net_minor: int


@dataclass(frozen=True)
class RowIssue:
    row: int
    message: str


@dataclass(frozen=True)
class SalesImport:
    source_name: str
    source_sha256: str
    sheet: str
    lines: tuple[SaleLine, ...]
    source_rows: tuple[int, ...]
    issues: tuple[RowIssue, ...]


def read_sales(path: Path) -> SalesImport:
    """Load a worksheet of literal values and report rejected rows without coercion.

    The demonstration schema uses integer minor currency units. An identifier
    must be a text cell so Excel cannot silently strip its leading zeros.
    """
    payload = path.read_bytes()
    workbook = load_workbook(BytesIO(payload), read_only=True, keep_links=False)
    sheet_name = "Sales"
    expected = ("customer_code", "order_id", "order_date", "net_minor")
    lines = []
    source_rows = []
    issues = []

    try:
        if sheet_name not in workbook.sheetnames:
            raise ValueError("Missing Sales worksheet")
        rows = workbook[sheet_name].iter_rows()
        header = tuple(cell.value for cell in next(rows, ()))
        if header != expected:
            raise ValueError("Sales worksheet headers do not match the demo schema")

        for row_number, cells in enumerate(rows, start=2):
            values = tuple(cell.value for cell in cells)
            if all(value is None for value in values):
                continue

            error = None
            if any(cell.data_type in {"f", "e"} for cell in cells):
                error = "Use literal cells without formulas or Excel errors"
            else:
                code, order, ordered_at, amount = values
                if not isinstance(code, str) or not code.strip():
                    error = "Customer code must be nonempty text"
                elif not isinstance(order, str) or not order.strip():
                    error = "Order ID must be nonempty text"
                elif not isinstance(ordered_at, date):
                    error = "Order date must be an Excel date"
                elif type(amount) is not int:
                    error = "Net amount must be an integer in minor currency units"
                else:
                    if isinstance(ordered_at, datetime):
                        ordered_at = ordered_at.date()
                    lines.append(SaleLine(code, order, ordered_at, amount))
                    source_rows.append(row_number)

            if error:
                issues.append(RowIssue(row_number, error))
    finally:
        workbook.close()

    return SalesImport(
        path.name, sha256(payload).hexdigest(), sheet_name, tuple(lines),
        tuple(source_rows), tuple(issues),
    )
