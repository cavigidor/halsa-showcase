"""Inventory cover and invoice ageing."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

from . import params as P

BUCKETS = ("0-30", "31-60", "61-90", "90+")


def inventory(df, products: list[dict], stock: dict[str, int], asof: date) -> list[dict]:
    """Months of cover = stock on hand / average monthly outflow over the last 12 months."""
    start = (asof - timedelta(days=365)).isoformat()
    year = df[(df["day"] > start) & (df["day"] <= asof.isoformat())]
    outflow = year.groupby("sku")["qty"].sum().to_dict()
    last = df[df["qty"] > 0].groupby("sku")["day"].max().to_dict()
    rows = []
    for p in products:
        sku, on_hand = p["sku"], stock[p["sku"]]
        monthly = outflow.get(sku, 0) / 12
        cover = on_hand / monthly if monthly > 0 else None   # no outflow: cover is unknown, not infinite and not zero
        if p["status"] == "discontinued":
            status = "discontinued"
        elif cover is None:
            status = "no_movement"
        else:
            status = "reorder" if cover < p["min"] else "excess" if cover > p["max"] else "healthy"
        rows.append({"sku": sku, "stock": on_hand, "monthly": monthly, "cover": cover, "status": status,
                     "value": on_hand * p["cost"], "last": last.get(sku)})
    return rows


def ageing(entries, asof: date) -> dict[str, dict]:
    """Invoice age by account. Age is not overdue: payment terms are not part of this source.

    ``entries``: (account, issue date, signed amount). Credits keep their sign and are never aged.
    """
    out = defaultdict(lambda: dict.fromkeys((*BUCKETS, "credit"), 0))
    for account, issued, amount in entries:
        age = (asof - date.fromisoformat(issued)).days
        bucket = ("credit" if amount < 0 else "0-30" if age <= 30 else "31-60" if age <= 60 else "61-90" if age <= 90
                  else "90+")
        out[account][bucket] += amount
    return dict(out)
