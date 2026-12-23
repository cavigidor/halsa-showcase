"""Business metrics with pandas. Every function takes the published order lines and an explicit cutoff date."""
from __future__ import annotations

from datetime import date

import pandas as pd

from . import params as P

COLUMNS = ["order_id", "day", "customer", "sku", "qty", "net", "channel"]


def frame(lines) -> pd.DataFrame:
    df = pd.DataFrame(lines, columns=COLUMNS)
    df["year"] = df["day"].str[:4].astype(int)
    return df


def same_day(asof: date, year: int) -> date:
    try:
        return asof.replace(year=year)
    except ValueError:                                       # 29 February in a non-leap year
        return date(year, 2, 28)


def between(df, start: date, end: date):
    return df[(df["day"] >= start.isoformat()) & (df["day"] <= end.isoformat())]


def kpis(df, start: date, end: date) -> dict:
    part = between(df, start, end)
    sales = part[part["net"] > 0]                            # a return reduces revenue but is not an order
    revenue, orders = int(part["net"].sum()), int(sales["order_id"].nunique())
    b2b = int(part.loc[part["channel"] == "B2B", "net"].sum())
    return {"revenue": revenue, "orders": orders, "customers": int(sales["customer"].nunique()),
            "average_order": revenue / orders if orders else None, "b2b_share": b2b / revenue if revenue else None}


def trends(df, asof: date) -> pd.DataFrame:
    """Year to date against the same calendar days of the previous year."""
    current = between(df, date(asof.year, 1, 1), asof).groupby("customer")["net"].sum()
    previous = between(df, date(asof.year - 1, 1, 1), same_day(asof, asof.year - 1)).groupby("customer")["net"].sum()
    out = pd.DataFrame({"previous": previous, "current": current}).fillna(0).astype(int)
    out["change"] = ((out["current"] - out["previous"]) / out["previous"]).where(out["previous"] > 0)
    return out


def trend_status(df, start: date, end: date) -> dict[str, str]:
    """Each customer's direction in a period against the same calendar days one year earlier."""
    current = between(df, start, end).groupby("customer")["net"].sum()
    previous = between(df, same_day(start, start.year - 1), same_day(end, end.year - 1)).groupby("customer")["net"].sum()
    first = df[df["net"] > 0].groupby("customer")["day"].min()
    out = {}
    for code in sorted(set(current.index) | set(previous.index)):
        now, before = int(current.get(code, 0)), int(previous.get(code, 0))
        if now <= 0 and before <= 0:
            continue
        if before <= 0:
            out[code] = "new" if first[code] >= start.isoformat() else "returned"
        elif now <= 0:
            out[code] = "stopped"
        else:
            change = (now - before) / before
            out[code] = "growing" if change >= P.TREND_BAND else "declining" if change <= -P.TREND_BAND else "stable"
    return out


def lifecycle(df, customers: list[dict], asof: date) -> dict[str, str]:
    """new | active | inactive (bought this year, now quiet) | dormant (nothing this year) | closed"""
    orders = df[df["net"] > 0].groupby("customer")["day"].agg(["min", "max"])
    out = {}
    for c in customers:
        code = c["code"]
        if c["closed"]:
            out[code] = "closed"
        elif code not in orders.index:
            out[code] = "no_sales"
        else:
            first, last = (date.fromisoformat(x) for x in orders.loc[code])
            if last.year < asof.year:
                out[code] = "dormant"
            elif (asof - first).days <= P.NEW_DAYS:
                out[code] = "new"
            else:
                out[code] = "inactive" if (asof - last).days > P.INACTIVE_DAYS else "active"
    return out


def winback(df, customers: list[dict], asof: date) -> list[dict]:
    """Dormant accounts worth a call, ranked by documented rules rather than a predictive score.

    Tier 1: three or more strong years. Tier 2: two. Tier 3: one, if it was in the last two years.
    """
    segment = lifecycle(df, customers, asof)
    years = list(range(asof.year - 5, asof.year))
    table = df.pivot_table(index="customer", columns="year", values="net", aggfunc="sum", fill_value=0)
    table = table.reindex(columns=years, fill_value=0)
    rows = []
    for c in customers:
        code = c["code"]
        if segment[code] != "dormant":
            continue
        by_year = {y: int(table.loc[code, y]) for y in years}
        total, strong = sum(by_year.values()), [y for y in years if by_year[y] >= P.STRONG_YEAR]
        if total < P.WINBACK_MIN_TOTAL:
            continue
        tier = 1 if len(strong) >= 3 else 2 if len(strong) == 2 else 3 if strong and strong[0] >= asof.year - 2 else None
        if tier:
            rows.append({"code": code, "tier": tier, "strong_years": strong, "total": total,
                         "last": df[(df["customer"] == code) & (df["net"] > 0)]["day"].max()})
    return sorted(rows, key=lambda x: (x["tier"], -x["total"], x["code"]))
