"""Validate incoming order lines and say exactly what happened to each problem.

Three outcomes, never blurred together:

* ``corrected``     a documented rule fixes it; the record is published
* ``flagged``       published as received, but a person should look at it
* ``undetermined``  the true value cannot be known from the data; the record is held out of every metric
"""
from __future__ import annotations

from dataclasses import dataclass, field, replace

from .sources import OrderLine

OUTCOME = {
    "duplicate_record": "corrected", "missing_order_account": "corrected",
    "possible_duplicate": "flagged", "source_conflict": "flagged",
    "missing_amount": "undetermined", "ambiguous_customer": "undetermined", "unknown_customer": "undetermined",
    "invalid_date": "undetermined", "foreign_currency": "undetermined",
}


@dataclass(frozen=True)
class Issue:
    kind: str
    order_id: str
    sku: str
    received: str
    amount: int | None
    account: str

    @property
    def outcome(self):
        return OUTCOME[self.kind]


@dataclass
class Validation:
    received: int
    published: list[OrderLine] = field(default_factory=list)
    held: list[OrderLine] = field(default_factory=list)
    duplicates: int = 0
    out_of_scope: int = 0
    issues: list[Issue] = field(default_factory=list)

    def balanced(self) -> bool:
        """Every received record is accounted for exactly once."""
        return self.received == len(self.published) + len(self.held) + self.duplicates + self.out_of_scope


def validate(lines: list[OrderLine], customers: set[str], currency="TRY") -> Validation:
    result = Validation(received=len(lines))
    by_guid: dict[str, OrderLine] = {}
    contents = set()
    trimmed = {}
    for code in customers:
        trimmed.setdefault(code.strip(), []).append(code)

    def note(kind, line, received):
        result.issues.append(Issue(kind, line.order_id, line.sku, str(received), line.net, line.order_account))

    for line in lines:
        if line.guid is not None:
            earlier = by_guid.get(line.guid)
            if earlier is not None:
                if earlier != line:
                    raise ValueError(f"line identity {line.guid} carries two different records")
                result.duplicates += 1
                note("duplicate_record", line, line.guid)
                continue
            by_guid[line.guid] = line
        if line.kind != "stock":
            result.out_of_scope += 1
            continue

        problem = None
        if line.day is None:
            problem = ("invalid_date", "not a calendar date")
        elif line.net is None:
            problem = ("missing_amount", "empty")
        elif line.currency != currency:
            problem = ("foreign_currency", line.currency)
        elif not line.order_account.strip():
            if line.invoice_account in customers:            # documented fallback: the ordering party, else the invoice party
                note("missing_order_account", line, "empty")
                line = replace(line, order_account=line.invoice_account)
            else:
                problem = ("unknown_customer", line.invoice_account)
        elif line.order_account not in customers:
            near = line.order_account.strip() in trimmed
            problem = ("ambiguous_customer" if near else "unknown_customer", f"“{line.order_account}”")
        if problem:
            note(problem[0], line, problem[1])
            result.held.append(line)
            continue
        if line.content() in contents:
            note("possible_duplicate", line, line.guid)
        contents.add(line.content())
        result.published.append(line)
    return result
