"""Adapted illustration of exact registration matching and channel evidence."""

from collections.abc import Collection
from dataclasses import dataclass
from typing import Literal


Status = Literal["registered", "not_on_list", "review", "unknown"]


@dataclass(frozen=True)
class B2BStatus:
    registration: Status
    explanation: str


def classify_customer(
    order_customer_code: str,
    registration_codes: Collection[str] | None,
    *,
    invoice_account_code: str | None = None,
    has_b2b_orders: bool | None,
) -> B2BStatus:
    """Match the ordering party exactly and keep B2B purchases separate.

    None represents an unavailable registration export or unknown channel
    evidence. A miss in the supplied list only establishes absence from it.
    """
    if not order_customer_code.strip():
        raise ValueError("An order-source customer code is required")
    if registration_codes is None:
        return B2BStatus("unknown", "Registration list unavailable")
    if order_customer_code in registration_codes:
        explanations = {
            True: "Exact registration with B2B orders",
            False: "Exact registration, no B2B orders observed",
            None: "Exact registration, channel evidence unavailable",
        }
        return B2BStatus("registered", explanations[has_b2b_orders])
    if any(code.strip() == order_customer_code.strip() for code in registration_codes):
        return B2BStatus("review", "Whitespace-only match")
    if invoice_account_code is not None and invoice_account_code in registration_codes:
        return B2BStatus("review", "Only the invoice account matches")
    if has_b2b_orders:
        return B2BStatus("review", "B2B orders found without an exact registration match")
    if has_b2b_orders is None:
        return B2BStatus("review", "No exact registration match and channel evidence unavailable")
    return B2BStatus("not_on_list", "No exact match in the supplied registration list")
