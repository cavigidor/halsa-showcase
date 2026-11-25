"""Adapted illustration of period comparisons and distinct-order averages."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date

import pandas as pd

from examples.data_validation import SaleLine


@dataclass(frozen=True)
class Period:
    start: date
    end: date

    def __post_init__(self) -> None:
        if self.start >= self.end:
            raise ValueError("Period end must follow its start")


@dataclass(frozen=True)
class CustomerComparison:
    customer_code: str
    previous_net_minor: int
    current_net_minor: int
    current_orders: int
    current_average_minor: float | None
    change_fraction: float | None
    win_back_candidate: bool


def compare_customers(
    lines: Iterable[SaleLine], previous: Period, current: Period
) -> list[CustomerComparison]:
    """Summarize a validated dataset across two non-overlapping date ranges.

    Each period includes its start and excludes its end. Callers supply the two
    comparable windows and resolve any import issues before comparing them.
    """
    if previous.end > current.start:
        raise ValueError("Comparison periods must be ordered and non-overlapping")

    records = []
    for line in lines:
        if previous.start <= line.order_date < previous.end:
            period = "previous"
        elif current.start <= line.order_date < current.end:
            period = "current"
        else:
            continue
        records.append((line.customer_code, period, line.order_id, line.net_minor))

    frame = pd.DataFrame(records, columns=["customer", "period", "order", "net"])
    grouped = frame.groupby(["customer", "period"]).agg(
        total=("net", "sum"), orders=("order", "nunique")
    )
    totals = {
        key: (int(row.total), int(row.orders))
        for key, row in grouped.iterrows()
    }

    comparisons = []
    for code in sorted(frame["customer"].unique()):
        before, previous_orders = totals.get((code, "previous"), (0, 0))
        after, current_orders = totals.get((code, "current"), (0, 0))
        comparisons.append(CustomerComparison(
            customer_code=code,
            previous_net_minor=before,
            current_net_minor=after,
            current_orders=current_orders,
            current_average_minor=after / current_orders if current_orders else None,
            change_fraction=(after - before) / before if before > 0 else None,
            win_back_candidate=previous_orders > 0 and current_orders == 0,
        ))
    return comparisons
