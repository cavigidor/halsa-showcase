"""Compare the API extraction with the Excel export, document by document.

A difference is classified by what the evidence supports. A probable cause is labelled probable, and an unexplained
difference stays unexplained; neither source is silently overwritten.
"""
from __future__ import annotations

from collections import defaultdict

from .sources import OrderLine


def _documents(lines):
    totals, created = defaultdict(int), {}
    for line in lines:
        totals[line.order_id] += line.net or 0
        created[line.order_id] = line.created_at
    return totals, created


def reconcile(api: list[OrderLine], excel: list[OrderLine], exported_at: str, incomplete=()) -> list[dict]:
    """``incomplete``: orders with a line held by validation, whose totals therefore cannot be compared."""
    a, created = _documents(api)
    e, _ = _documents(excel)
    rows = []
    for order in sorted(set(a) | set(e) | set(incomplete)):
        if order in incomplete:
            status = "not_comparable"
        elif order not in e:
            status = "after_export" if (created[order] or "") > exported_at else "only_api"
        elif order not in a:
            status = "only_excel"
        else:
            status = "matched" if a[order] == e[order] else "amount_differs"
        rows.append({"order_id": order, "api": a.get(order), "excel": e.get(order), "status": status})
    return rows
