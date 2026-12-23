"""Read-only ERP API extraction, exercised against an in-process mock server.

The client can only issue GET requests, paces itself below the rate limit, honours Retry-After, and stops at once when
credentials are rejected. ``MockErp`` stands in for the ERP. There is no network code in this repository.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta


class AuthRejected(Exception):
    """401/403: stop the run. Retrying a rejected key only makes things worse."""


class ExtractionFailed(Exception):
    pass


@dataclass
class Response:
    status: int
    body: dict | None = None
    headers: dict = field(default_factory=dict)


class MockErp:
    """Serves synthetic order lines page by page. ``faults`` maps a request number to a response status."""

    def __init__(self, records, faults=None):
        self.records, self.faults, self.requests = list(records), dict(faults or {}), []

    def handle(self, method: str, path: str, query: dict) -> Response:
        self.requests.append((method, path, dict(query)))
        if method != "GET":
            return Response(405)
        status = self.faults.get(len(self.requests))
        if status:
            return Response(status, headers={"Retry-After": "30"} if status == 429 else {})
        rows = [x for x in self.records if query["from"] <= x["doc_date"][:10] < query["to"]]
        start = (query["page"] - 1) * query["limit"]
        return Response(200, {"rows": rows[start:start + query["limit"]], "has_more": start + query["limit"] < len(rows)})


class ErpClient:
    MAX_ATTEMPTS = 3

    def __init__(self, transport, *, per_minute=50, sleep=lambda seconds: None):
        self._transport, self._gap, self._sleep = transport, 60 / per_minute, sleep
        self.log: list[dict] = []

    def _get(self, path, query):
        for attempt in range(1, self.MAX_ATTEMPTS + 1):
            if self.log:
                self._sleep(self._gap)
            response = self._transport.handle("GET", path, query)
            self.log.append({"page": query["page"], "status": response.status, "attempt": attempt})
            if response.status == 200:
                return response.body
            if response.status in (401, 403):
                raise AuthRejected(str(response.status))
            if response.status == 429 and attempt < self.MAX_ATTEMPTS:
                self._sleep(min(60, max(1, int(response.headers.get("Retry-After", 30)))))
                continue
            raise ExtractionFailed(f"HTTP {response.status} on page {query['page']}")
        raise ExtractionFailed("retries exhausted")

    def order_lines(self, start: date, end: date, limit=50):
        """Every order line dated in [start, end). Nothing is returned unless all pages arrived."""
        rows, page = [], 1
        while True:
            body = self._get("/order-lines", {"from": start.isoformat(), "to": end.isoformat(), "page": page,
                                              "limit": limit})
            rows += body["rows"]
            if not body["has_more"]:
                return rows
            page += 1


def month_ranges(start: date, end: date) -> list[tuple[date, date]]:
    """Contiguous, non-overlapping [from, to) ranges, so that no day is fetched twice or missed."""
    out = []
    while start < end:
        following = min((start.replace(day=1) + timedelta(days=32)).replace(day=1), end)
        out.append((start, following))
        start = following
    return out
