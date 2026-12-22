"""Build the demo's data file and the control totals that both test suites check against.

    python -m pipeline.build            write the files
    python -m pipeline.build --check    fail if the committed files differ from a fresh build
"""
from __future__ import annotations

import json
import sys
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

from . import params as P
from .b2b import b2b_status
from .crm.api import seeded
from .crm.service import daily_queue, outreach_status
from .erp_api import ErpClient, MockErp
from .metrics import frame, kpis, lifecycle, same_day, trend_status, trends, winback
from .operations import ageing, inventory
from .publish import Generation, refresh
from .recommend import group_associations, recommend
from .synth import generate

ROOT = Path(__file__).resolve().parent.parent
DATASET, CONTROL = ROOT / "demo/data/dataset.js", ROOT / "data/synthetic/control_totals.json"


def run_refresh(data: dict, faults=None) -> tuple[Generation, Generation, ErpClient]:
    before = Generation(P.BASELINE_ASOF, tuple(map(tuple, data["lines"])))
    client = ErpClient(MockErp(data["batch"]["api"], faults))
    after = refresh(before, client, start=P.BASELINE_ASOF + timedelta(days=1), end=P.BATCH_ASOF + timedelta(days=1),
                    asof=P.BATCH_ASOF, customers={c["code"] for c in data["customers"]},
                    excel_rows=data["batch"]["excel"], exported_at=data["meta"]["exportedAt"])
    return before, after, client


def summarize(data: dict, generation: Generation, state: str) -> dict:
    asof, customers, products = generation.asof, data["customers"], data["products"]
    df = frame(generation.lines)
    start = date(asof.year, 1, 1)
    segments = lifecycle(df, customers, asof)
    lost = winback(df, customers, asof)
    pairs = group_associations(df, {p["sku"]: p["group"] for p in products}, asof)
    change = trends(df, asof)
    change = change.assign(segment=[segments[c] for c in change.index])
    falling = change[(change["change"] <= P.DECLINE_ALERT) & (change["previous"] >= P.DECLINE_MIN_PRIOR)
                     & change["segment"].isin(["active", "inactive"])].reset_index()
    falling = falling.sort_values(["change", "customer"]).rename(columns={"customer": "code"}).to_dict("records")
    crm = seeded(data)
    days = df[df["net"] > 0].groupby("customer")["day"].agg(list).to_dict()
    outreach = {}
    for code in sorted({x["code"] for x in data["crm"]["interactions"]} | {w["code"] for w in lost}):
        f = crm.followup(code)
        outreach[code] = outreach_status(days.get(code, []), [x["on"] for x in crm.interactions(code)],
                                         f["state"] if f else None)
    b2b = b2b_status(df, customers, data["registration"], asof)
    ages = ageing([(x[0], x[2], x[3]) for x in data["receivables"][state]], asof)
    stock = inventory(df, products, data["stock"][state], asof)
    return {
        "asof": asof.isoformat(), "lines": len(df), "all_time_net": int(df["net"].sum()),
        "ytd": kpis(df, start, asof), "prior_ytd": kpis(df, date(asof.year - 1, 1, 1), same_day(asof, asof.year - 1)),
        "trend": dict(sorted(Counter(trend_status(df, start, asof).values()).items())),
        "segments": dict(sorted(Counter(segments.values()).items())),
        "winback": [{k: w[k] for k in ("code", "tier", "total", "last")} for w in lost],
        "pairs": [[p["source"], p["target"], p["source_buyers"], p["pair_buyers"], round(p["confidence"], 6),
                   round(p["lift"], 6)] for p in pairs],
        "recommendations": {w["code"]: {"reorder": [x["sku"] for x in r["reorder"]], "gaps": [x["sku"] for x in r["gaps"]],
                                        "skipped": r["skipped"]}
                            for w in lost for r in [recommend(df, products, data["stock"][state], pairs, w["code"], asof)]},
        "b2b": dict(sorted(Counter(b2b["status"].values()).items())), "registration_only": b2b["registration_only"],
        "inventory": dict(sorted(Counter(x["status"] for x in stock).items())),
        "inventory_value": sum(x["value"] for x in stock),
        "receivables": {k: sum(v[k] for v in ages.values()) for k in ("0-30", "31-60", "61-90", "90+", "credit")},
        "outreach": outreach,
        "queue": [[x["code"], x["reason"]] for x in daily_queue(crm.followups(), lost, falling)],
    }


def control(data: dict) -> dict:
    before, after, _ = run_refresh(data, {2: 429})
    v = after.validation
    return {
        "baseline": summarize(data, before, "baseline"), "refreshed": summarize(data, after, "batch"),
        "refresh": {"received": v.received, "published": len(v.published), "held": len(v.held),
                    "duplicates": v.duplicates, "out_of_scope": v.out_of_scope,
                    "published_net": sum(x.net for x in v.published),
                    "issues": dict(sorted(Counter(x.kind for x in v.issues).items())),
                    "reconciliation": dict(sorted(Counter(x["status"] for x in after.reconciliation).items()))},
    }


def render(data: dict) -> tuple[str, str]:
    """Codes are replaced by positions in the browser file to keep it small; nothing else changes."""
    customer = {c["code"]: n for n, c in enumerate(data["customers"])}
    sku = {p["sku"]: n for n, p in enumerate(data["products"])}
    packed = {**data, "lines": [[int(o[3:]) * (1 if o.startswith("SO") else -1), d, customer[c], sku[s], q, n,
                                 int(ch == "B2B")] for o, d, c, s, q, n, ch in data["lines"]]}
    body = json.dumps(packed, ensure_ascii=False, separators=(",", ":"))
    script = "/* Generated by python -m pipeline.build. Entirely synthetic. */\nglobalThis.HALSA_DATA=" + body + ";\n"
    return script, json.dumps(control(data), ensure_ascii=False, indent=1) + "\n"


def main() -> int:
    outputs = dict(zip((DATASET, CONTROL), render(generate())))
    if "--check" in sys.argv:
        stale = [p.name for p, text in outputs.items() if not p.exists() or p.read_text(encoding="utf-8") != text]
        print("Up to date" if not stale else f"Out of date: {', '.join(stale)}")
        return bool(stale)
    for path, text in outputs.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        print(f"{path.relative_to(ROOT)}: {len(text) // 1024} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
