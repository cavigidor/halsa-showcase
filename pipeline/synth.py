"""Generate the fictional dataset from scratch.

Nothing here is derived from, sampled from, or calibrated against real records. A fixed seed makes every run
identical, so the published metrics can be re-created and checked.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from random import Random

from . import params as P

SEED = 48151
REPS = [("R1", "Ilgın T.", "Marmara"), ("R2", "Rüzgar K.", "Aegean"), ("R3", "Defne A.", "Central Anatolia"),
        ("R4", "Toprak S.", "Mediterranean"), ("R5", "Nehir B.", "Black Sea")]
CITIES = {"R1": ["Istanbul", "Bursa", "Kocaeli", "Edirne"], "R2": ["Izmir", "Manisa", "Aydın", "Muğla"],
          "R3": ["Ankara", "Eskişehir", "Konya", "Kayseri"], "R4": ["Antalya", "Adana", "Mersin", "Hatay"],
          "R5": ["Samsun", "Trabzon", "Ordu", "Rize"]}

GROUPS = {
    "Notebooks": (["A5 ruled notebook", "A4 spiral notebook", "Pocket notepad", "Hardcover journal", "Weekly planner",
                   "Squared exercise book", "Dotted sketch journal"], 38),
    "Writing": (["Ballpoint set of 12", "Gel pen trio", "Fineliner set", "Highlighter pack", "Graphite pencil dozen",
                 "Whiteboard marker set", "Rollerball pen"], 52),
    "Art supplies": (["Watercolour set 24", "Acrylic tube set", "Brush set of 10", "Canvas panel pack",
                      "Coloured pencil tin", "Oil pastel set", "Drawing pad A3"], 88),
    "Filing": (["Ring binder", "Expanding file", "Clear pocket pack", "Document box", "Suspension folder set",
                "Clipboard folio", "Index divider set"], 44),
    "School sets": (["Primary starter set", "Geometry set", "Pencil case kit", "Craft paper kit", "Classroom glue pack",
                     "Safety scissors box", "Crayon class pack"], 72),
    "Desk accessories": (["Desk organiser", "Stapler and pins", "Tape dispenser", "Letter tray", "Desk calculator",
                          "Monitor riser", "Hole punch"], 96),
    "Paper": (["A4 copy paper box", "Coloured card pack", "Sticky note cube", "Label sheet pack", "Envelope box",
               "Kraft roll", "Photo paper pack"], 64),
    "Gift and packaging": (["Gift wrap assortment", "Ribbon box", "Gift bag set", "Greeting card box", "Tissue paper pack",
                            "Sticker roll", "Keepsake box"], 40),
}
SERIES = ["Yelken", "Lodos", "Kıyı", "Yakamoz", "Poyraz", "Mercan", "Ada"]

# Each customer type favours a core of product groups and sometimes adds a companion group. The companion
# structure is what the association step later rediscovers from transactions.
TYPES = {
    "School stationer": (["School sets", "Notebooks", "Writing"], ["Art supplies", "Paper"], "Kırtasiye"),
    "Office supplier": (["Filing", "Paper", "Desk accessories"], ["Writing", "Notebooks"], "Ofis"),
    "Art and hobby": (["Art supplies", "Paper"], ["Gift and packaging", "Notebooks"], "Sanat Evi"),
    "Gift shop": (["Gift and packaging", "Notebooks"], ["Art supplies", "Desk accessories"], "Hediyelik"),
    "Bookshop": (["Notebooks", "Writing", "Gift and packaging"], ["School sets", "Desk accessories"], "Kitabevi"),
}
NAME_A = ["Lodos", "Poyraz", "Yakamoz", "Mercan", "Kırlangıç", "Martı", "Zeytindalı", "Karanfil", "Nar", "Ihlamur",
          "Gökkuşağı", "Deniz Feneri", "Badem", "Kardelen", "Papatya", "Ayçiçeği", "Sarmaşık", "Çakıltaşı",
          "Uğurböceği", "Turna", "Yıldıztozu"]

BEHAVIOURS = (["steady"] * 34 + ["growing"] * 12 + ["declining"] * 12 + ["inactive"] * 7 + ["dormant_high"] * 11
              + ["dormant_mid"] * 7 + ["dormant_low"] * 4 + ["dormant_closed"] * 3 + ["new"] * 7
              + ["reactivated"] * 4 + ["reactivates_in_batch"] * 1)
SEASON = [1.15, .8, .8, .75, .8, .75, .9, 1.6, 1.9, 1.05, .8, .7]


class Rand:
    """Only Random.random() is used, because its sequence is stable across Python versions."""

    def __init__(self, seed: int):
        self._r = Random(seed)

    def f(self, lo=0.0, hi=1.0):
        return lo + (hi - lo) * self._r.random()

    def i(self, lo, hi):
        return lo + int(self._r.random() * (hi - lo + 1))

    def pick(self, seq):
        return seq[int(self._r.random() * len(seq))]

    def chance(self, p):
        return self._r.random() < p

    def shuffled(self, seq):
        return [seq[n] for _, n in sorted((self._r.random(), n) for n in range(len(seq)))]


def _products(r: Rand):
    out = []
    for g, (group, (names, base)) in enumerate(GROUPS.items()):
        for n, name in enumerate(names):
            price = round(base * r.f(.7, 1.6))
            out.append({"sku": f"P{g + 1}{n + 1:02d}", "name": f"{SERIES[(n + g) % 7]} {name}", "group": group,
                        "price": price, "cost": round(price * r.f(.55, .7)), "supplier": f"S{(g % 6) + 1}",
                        "status": "discontinued" if (g * 7 + n) in (4, 17, 33, 47) else "active"})
    return out


def _customers(r: Rand):
    out, types = [], list(TYPES)
    for n, behaviour in enumerate(r.shuffled(BEHAVIOURS)):
        kind = types[n % len(types)]
        rep = REPS[r.i(0, 4)][0]
        core, extra, suffix = TYPES[kind]
        groups = list(core) + [g for g in extra if r.chance(.62)]
        if len(groups) == len(core) + len(extra) and r.chance(.3):
            groups.pop()
        out.append({"code": f"C-{1001 + n}", "name": f"{NAME_A[(n // len(types)) % len(NAME_A)]} {suffix}", "type": kind,
                    "city": r.pick(CITIES[rep]), "rep": rep, "closed": behaviour == "dormant_closed",
                    "_b": behaviour, "_groups": groups})
    return out


def _yearly_plan(behaviour: str, r: Rand):
    """{year: annual net target}, first month and last month of trading."""
    base = r.f(90_000, 330_000)
    if behaviour in ("dormant_mid", "reactivates_in_batch"):
        base = r.f(75_000, 130_000)
    if behaviour == "dormant_low":
        base = r.f(12_000, 28_000)
    start = r.pick([2021, 2021, 2021, 2022, 2022, 2023])
    plan = {}
    for y in range(start, 2027):
        plan[y] = base * (1.05 ** (y - start)) * r.f(.86, 1.14)
    last = date(2026, 11, 30)
    if behaviour == "growing":
        plan[2026] = plan.get(2025, base) * r.f(1.25, 1.75)
    elif behaviour == "declining":
        plan[2026] = plan.get(2025, base) * r.f(.35, .68)
    elif behaviour == "inactive":
        last = date(2026, r.i(3, 6), 20)
    elif behaviour.startswith("dormant"):
        last = date(r.pick([2023, 2024, 2024, 2025]), r.i(5, 12), 24)
        if behaviour == "dormant_mid":
            last = date(2025, r.i(6, 11), 18)
            since = r.pick([2024, 2025])
            plan = {y: v * (1 if since == 2024 else 1.9) for y, v in plan.items() if y >= since}
    elif behaviour == "new":
        plan = {2026: base * .8}
    elif behaviour in ("reactivated", "reactivates_in_batch"):
        last = date(2025, r.i(3, 7), 15)
        plan = {y: v for y, v in plan.items() if y <= 2025} or {2024: base, 2025: base}
    return plan, last


def _orders(customers, products, r: Rand):
    by_group = {}
    for p in products:
        by_group.setdefault(p["group"], []).append(p)
    lines, seq, contact = [], 10_000, {}

    def order(c, day, target):
        nonlocal seq
        seq += 1
        oid = f"SO-{seq}"
        n = r.i(2, 5)
        channel = "B2B" if day >= c["_b2b_from"] and day <= c["_b2b_to"] and r.chance(c["_b2b_p"]) else "Rep"
        used = set()
        for _ in range(n):
            g = c["_groups"][min(int(r.f() ** 1.35 * len(c["_groups"])), len(c["_groups"]) - 1)]
            p = r.pick(by_group[g])
            if p["sku"] in used:
                continue
            used.add(p["sku"])
            qty = max(6, round(target / n / p["price"] / 6) * 6)
            net = round(qty * p["price"] * (1.0 - r.pick([0, .03, .05, .08])))
            lines.append([oid, day.isoformat(), c["code"], p["sku"], qty, net, channel])
        if used and r.chance(.018):                          # an occasional return keeps signed amounts in play
            src = lines[-1]
            back = max(1, src[4] // 6)
            seq += 1
            later = min(day + timedelta(days=9), P.BATCH_ASOF)
            if later.month == day.month:
                lines.append([f"RT-{seq}", later.isoformat(), c["code"], src[3], -back, -round(src[5] * back / src[4]),
                              channel])

    for c in customers:
        plan, last = _yearly_plan(c["_b"], r)
        first_month = r.i(3, 8) if c["_b"] == "new" else 1
        per_year = r.i(5, 11)
        for y, annual in plan.items():
            weights = [SEASON[m] if (y > min(plan) or m + 1 >= first_month) else 0 for m in range(12)]
            total = sum(weights)
            for m in range(12):
                expected = per_year * weights[m] / total
                count = int(expected) + (1 if r.chance(expected - int(expected)) else 0)
                for _ in range(count):
                    day = date(y, m + 1, r.i(1, 28))
                    if day <= last:
                        order(c, day, annual / per_year * r.f(.6, 1.4))
        if c["_b"] == "reactivated":
            touched = date(2026, r.i(2, 7), r.i(3, 25))
            contact[c["code"]] = touched
            for step in range(r.i(2, 4)):
                day = touched + timedelta(days=12 + step * r.i(24, 33))
                if day <= date(2026, 10, 28):
                    order(c, day, r.f(9_000, 24_000))
        elif c["_b"] == "reactivates_in_batch":
            contact[c["code"]] = date(2026, 10, 21)
            order(c, date(2026, 11, 12), 26_400)
        elif c["_b"] in ("steady", "growing"):               # active accounts stay visibly active at month end
            order(c, date(2026, 10, r.i(2, 28)), annual / per_year * .4)
        elif c["_b"] == "new":
            order(c, date(2026, 9, r.i(2, 28)), annual / per_year)
    lines.sort(key=lambda x: (x[1], x[0], x[3]))
    return lines, contact


def _b2b_profile(customers, r: Rand):
    registration = []
    special = {"unregistered_buyer": 3, "space": 2, "invoice_only": 2}
    for c in customers:
        c["_b2b_from"], c["_b2b_to"], c["_b2b_p"] = date(2030, 1, 1), date(2030, 1, 1), 0
        c["invoice"] = c["code"]
        live = c["_b"] in ("steady", "growing", "declining", "new")
        roll = r.f()
        if live and special["unregistered_buyer"] and roll < .16:
            special["unregistered_buyer"] -= 1
            c.update(_b2b_from=date(2026, 1, 1), _b2b_to=date(2027, 1, 1), _b2b_p=.6)
        elif live and special["space"] and roll < .3:
            special["space"] -= 1
            registration.append(c["code"] + " ")
        elif live and special["invoice_only"] and roll < .42:
            special["invoice_only"] -= 1
            c["invoice"] = f"D-{c['code'][2:]}"
            registration.append(c["invoice"])
        elif roll < .72 or c["_b"] == "growing":
            registration.append(c["code"])
            kind = r.f()
            if kind < .58 and c["_b"] != "dormant_low":
                c.update(_b2b_from=date(r.i(2023, 2025), r.i(1, 12), 1), _b2b_to=date(2027, 1, 1), _b2b_p=r.f(.45, .9))
            elif kind < .76:
                c.update(_b2b_from=date(2023, 1, 1), _b2b_to=date(2025, r.i(1, 9), 28), _b2b_p=.55)
    return registration + ["C-0907", "C-0932"]                # registered codes that never appear in sales


def _stock(products, lines, asof: date, r: Rand):
    year_ago = (asof - timedelta(days=365)).isoformat()
    out = {}
    for n, p in enumerate(products):
        used = sum(x[4] for x in lines if x[3] == p["sku"] and year_ago < x[1] <= asof.isoformat())
        months = r.pick([.6, 1.1, 2.2, 2.8, 3.4, 4.1, 4.8, 9.5, 13.0])
        out[p["sku"]] = 0 if n in (9, 26, 40) else round(used / 12 * months)
        p.setdefault("min", 1.5)
        p.setdefault("max", 6.0)
    return out


def _receivables(lines, asof: date, r: Rand):
    orders = {}
    for oid, day, code, _sku, _q, net, _ch in lines:
        if day <= asof.isoformat() and oid.startswith("SO"):
            o = orders.setdefault(oid, [code, day, 0])
            o[2] += net
    out = []
    for oid, (code, day, net) in orders.items():
        age = (asof - date.fromisoformat(day)).days
        p = .85 if age <= 30 else .5 if age <= 60 else .22 if age <= 90 else .10 if age <= 150 else 0
        if r.chance(p):
            out.append([code, oid, day, round(net * r.pick([1, 1, 1, .5]))])
    credit = sorted({x[0] for x in out})
    out.append([credit[3], "CN-501", (asof - timedelta(days=18)).isoformat(), -14_200])
    lone = sorted({x[2] for x in lines} - set(credit))
    out.append([lone[2], "CN-502", (asof - timedelta(days=41)).isoformat(), -6_800])
    return out


def _payables(asof: date, r: Rand):
    names = ["Anka Paper Works", "Selvi Writing Co.", "Kumsal Art Materials", "Fındık Moulding", "Göl Packaging",
             "Tepe Binding"]
    return [[f"S{n + 1}", name, (asof - timedelta(days=r.i(4, 118))).isoformat(), round(r.f(18_000, 142_000))]
            for n, name in enumerate(names) for _ in range(r.i(2, 4))]


def _raw_batch(lines, customers, products, r: Rand):
    """November as an ERP API would return it, with realistic defects planted, plus the matching Excel export."""
    price = {p["sku"]: p["price"] for p in products}
    invoice = {c["code"]: c["invoice"] for c in customers}
    raw = []
    for n, (oid, day, code, sku, qty, net, channel) in enumerate(lines):
        gross = net + round(abs(net) * r.pick([0, .02, .05]))
        series, number = oid.split("-")
        raw.append({"guid": f"L{n + 1:04d}", "doc_series": series, "doc_no": int(number), "doc_date": day,
                    "order_account": code, "invoice_account": invoice[code], "sku": sku, "qty": qty, "gross": gross,
                    "discount_1": gross - net, "discount_2": 0, "currency": "TRY", "channel": channel,
                    "line_type": "stock", "created_at": f"{day}T10:{n % 60:02d}:00"})
    excel = {}
    for x in raw:                                            # the export merges repeated product lines per document
        key = (x["doc_series"], x["doc_no"], x["sku"])
        e = excel.setdefault(key, {"Belge No": f"{x['doc_series']}-{x['doc_no']}",
                                   "Tarih": datetime.fromisoformat(x["doc_date"]).strftime("%d.%m.%Y"),
                                   "Cari Kod": x["order_account"], "Ürün Kodu": x["sku"], "Miktar": 0, "Net Tutar": 0,
                                   "Kanal": x["channel"]})
        e["Miktar"] += x["qty"]
        e["Net Tutar"] += x["gross"] - x["discount_1"] - x["discount_2"]
    excel = list(excel.values())

    protected = {c["code"] for c in customers if c["_b"] == "reactivates_in_batch"}
    pool = [x for x in raw if x["order_account"] not in protected and x["qty"] > 0]
    pick = [pool[int(len(pool) * f)] for f in (.06, .14, .22, .31, .42, .5, .58, .67, .76, .84, .92)]
    pick[0]["gross"] = None                                                     # amount missing
    pick[1]["gross"] = None
    pick[2]["order_account"] = pick[2]["order_account"] + " "                   # code differs only by a space
    pick[3]["order_account"] = ""                                               # fall back to the invoice account
    pick[3]["invoice_account"] = pick[3]["invoice_account"].replace("D-", "C-")
    pick[4]["doc_date"] = "2026-11-31"                                          # impossible date
    pick[5].update(currency="EUR", gross=1_240, discount_1=0)                   # not converted without a rule
    pick[6]["order_account"] = "C-9999"                                         # not in the customer master
    twin = dict(pick[7], guid="L9001")                                          # same content, different identity
    raw.insert(raw.index(pick[7]) + 1, twin)
    for e in excel:                                                             # the two sources disagree on one amount
        if e["Belge No"] == f"SO-{pick[8]['doc_no']}" and e["Ürün Kodu"] == pick[8]["sku"]:
            e["Net Tutar"] -= 1_900
    for x in raw:                                                               # created after the Excel export
        if x["doc_no"] == pick[9]["doc_no"]:
            x["created_at"] = "2026-12-01T09:20:00"
    excel = [e for e in excel if e["Belge No"] != f"SO-{pick[9]['doc_no']}"]
    excel.append({"Belge No": "SO-19990", "Tarih": "17.11.2026", "Cari Kod": pick[10]["order_account"],
                  "Ürün Kodu": pick[10]["sku"], "Miktar": 24, "Net Tutar": 24 * price[pick[10]["sku"]], "Kanal": "Rep"})
    for n in range(3):                                                          # outside the reporting scope
        raw.append(dict(pool[n * 7], guid=f"L95{n:02d}", line_type="service", sku="FREIGHT", qty=1, gross=850,
                        discount_1=0))
    raw.insert(100, dict(raw[99]))                                              # the last row of page 1 is repeated
    raw.insert(101, dict(raw[98]))
    return raw, excel


def _crm_seed(customers, contact, r: Rand):
    interactions, followups = [], []

    def log(code, on, channel, outcome, action, rep, note=""):
        interactions.append({"id": len(interactions) + 1, "code": code, "on": on, "channel": channel,
                             "purpose": "sales", "outcome": outcome, "next": action, "owner": rep, "note": note})

    names = {k: n for k, n, _ in REPS}
    for c in customers:
        if c["code"] in contact:
            in_batch = c["_b"] == "reactivates_in_batch"
            log(c["code"], contact[c["code"]].isoformat(), "phone",
                "Interested, asked for a quote" if in_batch else "Agreed to a trial reorder",
                "Send price list for previous products", names[c["rep"]])
    quiet = [c for c in customers if c["_b"] in ("dormant_high", "dormant_mid")]
    script = [("2026-09-16", "phone", "No answer", "Try again next month", "2026-11-26"),
              ("2026-10-07", "whatsapp", "Asked for the new catalogue", "Send catalogue, then call", "2026-12-01"),
              ("2026-10-15", "visit", "Buying from another supplier", "Revisit before school season", "2027-02-15"),
              ("2026-11-05", "phone", "Interested, asked for a quote", "Prepare quote", "2026-12-04"),
              ("2026-08-19", "email", "Not interested for now", "", None)]
    for c, (on, channel, outcome, action, due) in zip(quiet[2:], script):
        log(c["code"], on, channel, outcome, action, names[c["rep"]])
        if due:
            followups.append({"code": c["code"], "purpose": "sales", "due": due, "next": action,
                              "owner": names[c["rep"]]})
    active = [c for c in customers if c["_b"] == "declining"][:3]
    for c, on in zip(active, ("2026-10-02", "2026-10-20", "2026-11-11")):
        log(c["code"], on, r.pick(["phone", "visit"]), "Discussed slower orders", "Review range together",
            names[c["rep"]])
    interactions.sort(key=lambda x: (x["on"], x["id"]))
    for n, x in enumerate(interactions):
        x["id"] = n + 1
    return interactions, followups


def generate() -> dict:
    r = Rand(SEED)
    products = _products(r)
    customers = _customers(r)
    registration = _b2b_profile(customers, r)
    lines, contact = _orders(customers, products, r)
    cut = P.BASELINE_ASOF.isoformat()
    before = [x for x in lines if x[1] <= cut]
    november = [x for x in lines if x[1] > cut]
    stock_before = _stock(products, before, P.BASELINE_ASOF, r)
    receipts = {p["sku"]: 0 for p in products}
    sold = {p["sku"]: sum(x[4] for x in november if x[3] == p["sku"]) for p in products}
    for p in products:
        if stock_before[p["sku"]] < sold[p["sku"]]:
            receipts[p["sku"]] = sold[p["sku"]] * 2
    stock_after = {k: v - sold[k] + receipts[k] for k, v in stock_before.items()}
    raw, excel = _raw_batch(november, customers, products, r)
    interactions, followups = _crm_seed(customers, contact, r)
    public = [{k: v for k, v in c.items() if not k.startswith("_")} for c in customers]
    return {
        "meta": {"notice": "Entirely synthetic. No record describes a real company, person or transaction.",
                 "seed": SEED, "currency": "TRY", "exportedAt": "2026-11-30T18:00:00"},
        "params": P.AS_JSON,
        "reps": [{"id": a, "name": b, "region": c} for a, b, c in REPS],
        "customers": public, "products": products, "registration": registration,
        "lines": before, "batch": {"api": raw, "excel": excel},
        "stock": {"baseline": stock_before, "batch": stock_after},
        "receivables": {"baseline": _receivables(before, P.BASELINE_ASOF, r),
                        "batch": _receivables(lines, P.BATCH_ASOF, r)},
        "payables": {"baseline": _payables(P.BASELINE_ASOF, r), "batch": _payables(P.BATCH_ASOF, r)},
        "crm": {"interactions": interactions, "followups": followups},
    }
