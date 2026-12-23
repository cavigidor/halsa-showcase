"""Explainable product recommendations. Rules and counts only: there is no machine learning here.

1. Reorder: products this customer bought most, that are still active and in stock.
2. Assortment gap: a product group the customer never bought, although active customers who buy one of its groups
   usually buy it too. Reported with the counts behind it: buyers, joint buyers, confidence and lift.
"""
from __future__ import annotations

from datetime import date, timedelta

import pandas as pd

from . import params as P


def group_associations(df: pd.DataFrame, groups: dict[str, str], asof: date) -> list[dict]:
    start = (asof - timedelta(days=P.WINDOW_DAYS)).isoformat()
    recent = df[(df["day"] > start) & (df["day"] <= asof.isoformat()) & (df["net"] > 0)]
    bought = {g: set(c) for g, c in recent.assign(group=recent["sku"].map(groups)).groupby("group")["customer"]}
    cohort = recent["customer"].nunique()
    pairs = []
    for source, a in bought.items():
        for target, b in bought.items():
            both = len(a & b)
            if source == target or not both:
                continue
            confidence, lift = both / len(a), both / len(a) / (len(b) / cohort)
            if (len(a) >= P.MIN_SOURCE_BUYERS and len(b) >= P.MIN_TARGET_BUYERS and both >= P.MIN_PAIR_BUYERS
                    and confidence >= P.MIN_CONFIDENCE and lift >= P.MIN_LIFT):
                pairs.append({"source": source, "target": target, "source_buyers": len(a), "pair_buyers": both,
                              "confidence": confidence, "lift": lift})
    return sorted(pairs, key=lambda x: (-x["confidence"], -x["lift"], -x["pair_buyers"], x["source"], x["target"]))


def recommend(df, products: list[dict], stock: dict[str, int], pairs: list[dict], code: str, asof: date) -> dict:
    info = {p["sku"]: p for p in products}
    available = {s for s, p in info.items() if p["status"] == "active" and stock[s] > 0}
    own = df[(df["customer"] == code) & (df["net"] > 0)]
    history = own.groupby("sku").agg(spend=("net", "sum"), orders=("order_id", "nunique"), last=("day", "max")).reset_index()
    history = history.sort_values(["spend", "sku"], ascending=[False, True]).to_dict("records")
    reorder = [{k: x[k] for k in ("sku", "spend", "orders", "last")} for x in history if x["sku"] in available]
    skipped = [x["sku"] for x in history[:P.MAX_REORDER] if x["sku"] not in available]

    owned = {info[s]["group"] for s in own["sku"]}
    start = (asof - timedelta(days=P.WINDOW_DAYS)).isoformat()
    recent = df[(df["day"] > start) & (df["day"] <= asof.isoformat()) & (df["net"] > 0)]
    gaps, seen = [], set()
    for pair in pairs:
        if pair["source"] not in owned or pair["target"] in owned or pair["target"] in seen:
            continue
        seen.add(pair["target"])
        options = recent[recent["sku"].isin({s for s in available if info[s]["group"] == pair["target"]})]
        ranked = options.groupby("sku")["customer"].nunique().reset_index().sort_values(["customer", "sku"],
                                                                                        ascending=[False, True])
        if len(ranked):
            gaps.append({**pair, "sku": ranked.iloc[0]["sku"], "sku_buyers": int(ranked.iloc[0]["customer"])})
    return {"reorder": reorder[:P.MAX_REORDER], "gaps": gaps[:P.MAX_GAPS], "skipped": skipped}
