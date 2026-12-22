"""Interaction history and follow-ups on SQLite, checked against ERP customers.

Rules carried over from the internal module:

* interactions are append-only; a correction is a new entry
* each customer has at most one current follow-up, and it is only ever set explicitly, never inferred
* an unknown customer code is refused; codes are matched exactly
* a closed account can have history recorded, but not a sales follow-up
* no record means "unknown", never "not contacted"
"""
from __future__ import annotations

import sqlite3
from datetime import date

CHANNELS = ("phone", "whatsapp", "email", "visit", "other")
PURPOSES = ("sales", "collection", "service", "other")
ALLOWED_WHEN_CLOSED = ("collection", "service")
LIMITS = {"outcome": 120, "next": 160, "owner": 80, "note": 500}
SCHEMA = """
CREATE TABLE IF NOT EXISTS interactions (
    id INTEGER PRIMARY KEY, code TEXT NOT NULL, "on" TEXT NOT NULL, channel TEXT NOT NULL, purpose TEXT NOT NULL,
    outcome TEXT NOT NULL DEFAULT '', next TEXT NOT NULL DEFAULT '', owner TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS followups (
    code TEXT PRIMARY KEY, purpose TEXT NOT NULL, due TEXT NOT NULL, next TEXT NOT NULL DEFAULT '',
    owner TEXT NOT NULL DEFAULT '');
"""


class CrmError(Exception):
    def __init__(self, status: int, code: str):
        super().__init__(code)
        self.status, self.code = status, code


class Crm:
    def __init__(self, customers: list[dict], today: date, path=":memory:"):
        self.customers, self.today = {c["code"]: c for c in customers}, today
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)

    # reads ------------------------------------------------------------------------------------------------------------
    def interactions(self, code: str) -> list[dict]:
        rows = self.db.execute('SELECT * FROM interactions WHERE code = ? ORDER BY "on" DESC, id DESC', (code,))
        return [dict(x) for x in rows]

    def followup(self, code: str) -> dict | None:
        row = self.db.execute("SELECT * FROM followups WHERE code = ?", (code,)).fetchone()
        return {**dict(row), "state": self.due_state(row["due"])} if row else None

    def followups(self) -> list[dict]:
        rows = self.db.execute("SELECT * FROM followups ORDER BY due, code").fetchall()
        return [{**dict(x), "state": self.due_state(x["due"])} for x in rows]

    def due_state(self, due: str) -> str:
        today = self.today.isoformat()
        return "overdue" if due < today else "today" if due == today else "planned"

    # writes -----------------------------------------------------------------------------------------------------------
    def _customer(self, code):
        if code not in self.customers:
            raise CrmError(404, "customer_not_found")
        return self.customers[code]

    @staticmethod
    def _checked(values):
        for key, limit in LIMITS.items():
            if len(values.get(key) or "") > limit:
                raise CrmError(422, f"{key}_too_long")
        return {key: (values.get(key) or "").strip() for key in LIMITS}

    def _check_followup(self, code, purpose, due):
        if purpose not in PURPOSES:
            raise CrmError(422, "unknown_purpose")
        try:
            date.fromisoformat(due)
        except (TypeError, ValueError):
            raise CrmError(422, "invalid_date") from None
        if self._customer(code)["closed"] and purpose not in ALLOWED_WHEN_CLOSED:
            raise CrmError(409, "customer_closed")

    def log(self, code: str, *, on: str, channel: str, purpose="sales", followup: dict | None = None, **text) -> int:
        """Append one contact. An optional follow-up is a second explicit write in the same transaction."""
        self._customer(code)
        if channel not in CHANNELS or purpose not in PURPOSES:
            raise CrmError(422, "unknown_value")
        try:
            day = date.fromisoformat(on)
        except (TypeError, ValueError):
            raise CrmError(422, "invalid_date") from None
        if day > self.today:
            raise CrmError(422, "contact_in_future")
        clean = self._checked(text)
        if followup:
            self._check_followup(code, followup.get("purpose", "sales"), followup.get("due"))
            self._checked(followup)
        with self.db:
            cursor = self.db.execute(
                'INSERT INTO interactions (code, "on", channel, purpose, outcome, next, owner, note) '
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (code, on, channel, purpose, clean["outcome"], clean["next"], clean["owner"], clean["note"]))
            if followup:
                self._store_followup(code, followup)
        return cursor.lastrowid

    def _store_followup(self, code, f):
        clean = self._checked(f)
        self.db.execute("INSERT OR REPLACE INTO followups (code, purpose, due, next, owner) VALUES (?, ?, ?, ?, ?)",
                        (code, f.get("purpose", "sales"), f["due"], clean["next"], clean["owner"]))

    def set_followup(self, code: str, *, due: str, purpose="sales", **text) -> dict:
        self._check_followup(code, purpose, due)
        with self.db:
            self._store_followup(code, {"due": due, "purpose": purpose, **text})
        return self.followup(code)

    def clear_followup(self, code: str):
        self._customer(code)
        with self.db:
            self.db.execute("DELETE FROM followups WHERE code = ?", (code,))


def outreach_status(order_days: list[str], contacts: list[str], followup_state: str | None) -> str:
    """Join CRM contacts with ERP orders. (Extension for this demo; the internal module does not derive outcomes.)

    ``reactivated`` needs evidence from both systems: a contact made after 300 or more days without an order, and an
    ERP order after it. A salesperson cannot set it by hand, and it does not prove that the contact caused the order.
    """
    for contact in contacts:
        before = [d for d in order_days if d < contact]
        after = [d for d in order_days if d > contact]
        if before and after and (date.fromisoformat(contact) - date.fromisoformat(max(before))).days >= 300:
            return "reactivated"
    if followup_state:
        return f"followup_{followup_state}"
    return "contacted" if contacts else "no_record"


def daily_queue(followups: list[dict], winback: list[dict], declines: list[dict]) -> list[dict]:
    """One card per customer: promised follow-ups first, then win-back, then declining accounts.

    Anyone with a future follow-up is left alone until that date.
    """
    cards, seen = [], {f["code"] for f in followups if f["state"] == "planned"}
    for reason, rows in (("followup", [f for f in followups if f["state"] != "planned"]), ("winback", winback),
                         ("decline", declines)):
        for row in rows:
            if row["code"] not in seen:
                seen.add(row["code"])
                cards.append({"code": row["code"], "reason": reason})
    return cards
