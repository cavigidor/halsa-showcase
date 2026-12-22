"""B2B adoption: registration evidence and purchasing evidence are judged separately.

Registration comes from an external list and is matched by exact code. A near match is never counted as registered; it
goes to a person. A code missing from the list is "not on the list", which is not proof that the customer is unregistered.
"""
from __future__ import annotations

from datetime import date, timedelta

from examples.b2b_matching import classify_customer

from . import params as P


def b2b_status(df, customers: list[dict], registration: list[str], asof: date) -> dict:
    codes = set(registration)
    window = (asof - timedelta(days=P.B2B_WINDOW_DAYS)).isoformat()
    sales = df[df["net"] > 0]
    last_b2b = sales[sales["channel"] == "B2B"].groupby("customer")["day"].max().to_dict()
    known = set(sales["customer"])
    status = {}
    for c in customers:
        code = c["code"]
        if c["closed"] or code not in known:
            continue
        match = classify_customer(code, codes, invoice_account_code=None if c["invoice"] == code else c["invoice"],
                                  has_b2b_orders=code in last_b2b)
        if match.registration == "review":
            status[code] = ("verify_space" if "Whitespace" in match.explanation else
                            "verify_invoice" if "invoice" in match.explanation else "verify_buyer")
        elif match.registration == "not_on_list":
            status[code] = "not_listed"
        elif code not in last_b2b:
            status[code] = "never_used"
        else:
            status[code] = "buying" if last_b2b[code] > window else "lapsed"
    accounts = {c["code"] for c in customers} | {c["invoice"] for c in customers}
    return {"status": status, "last": last_b2b,
            "registration_only": sorted(x for x in codes if x.strip() not in accounts)}
