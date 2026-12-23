"""One refresh: extract, normalize, validate, reconcile, then publish everything or nothing."""
from __future__ import annotations

from dataclasses import dataclass, field, replace
from datetime import date

from .erp_api import ErpClient
from .quality import Issue, Validation, validate
from .reconcile import reconcile
from .sources import from_api, from_excel_row


@dataclass(frozen=True)
class Generation:
    """What the dashboard serves. Immutable: a refresh creates the next one."""
    asof: date
    lines: tuple
    number: int = 1
    validation: Validation | None = field(default=None, compare=False)
    reconciliation: tuple = ()


def refresh(current: Generation, client: ErpClient, *, start: date, end: date, asof: date, customers: set[str],
            excel_rows=(), exported_at="") -> Generation:
    """Return the next generation. Any exception leaves ``current`` untouched and still being served."""
    raw = client.order_lines(start, end)
    result = validate([from_api(x) for x in raw], customers)
    if not result.balanced():
        raise RuntimeError("record counts do not balance; nothing was published")
    excel = [from_excel_row(x) for x in excel_rows]
    rows = reconcile(result.published, excel, exported_at, incomplete={x.order_id for x in result.held})
    for row in rows:
        if row["status"] == "amount_differs":
            line = next(x for x in result.published if x.order_id == row["order_id"])
            result.issues.append(Issue("source_conflict", row["order_id"], "", f"API {row['api']} / Excel {row['excel']}",
                                       row["api"] - row["excel"], line.order_account))
    added = tuple((x.order_id, x.day, x.order_account, x.sku, x.qty, x.net, x.channel) for x in result.published)
    return replace(current, asof=asof, lines=current.lines + added, number=current.number + 1, validation=result,
                   reconciliation=tuple(rows))
