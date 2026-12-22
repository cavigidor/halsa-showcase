"""DESIGN PROPOSAL: one-way sync from the built-in follow-up module to an external CRM.

The Halsa project has no connection to an external CRM. This shows how one could be added safely:

* one direction only: follow-ups go out, nothing comes back
* customers are matched through an explicit code-to-id map; an unmapped code is blocked, never guessed
* every message has an idempotency key, so a retry after a lost response cannot create a second task
* temporary failures are retried a limited number of times; a version conflict waits for a person
"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class Message:
    key: str
    code: str
    payload: dict
    status: str = "pending"                 # pending | synced | retry | conflict | blocked | failed
    attempts: int = 0


class MockCrm:
    """A pretend external CRM. ``faults`` maps a request number to: 503, 409 or "lost" (saved, but no reply)."""

    def __init__(self, faults=None):
        self.tasks, self.faults, self.requests = {}, dict(faults or {}), 0

    def upsert(self, key: str, external_id: str, payload: dict) -> int:
        self.requests += 1
        fault = self.faults.get(self.requests)
        if fault in (503, 409):
            return fault
        if key not in self.tasks:
            self.tasks[key] = {"customer": external_id, **payload}
        return 504 if fault == "lost" else 200


@dataclass
class Outbox:
    mapping: dict[str, str]
    messages: dict[str, Message] = field(default_factory=dict)
    max_attempts: int = 3

    def add(self, code: str, version: int, payload: dict) -> Message:
        key = f"{code}:followup:{version}"
        return self.messages.setdefault(key, Message(key, code, payload))

    def flush(self, crm: MockCrm):
        for m in self.messages.values():
            if m.status not in ("pending", "retry"):
                continue
            if m.code not in self.mapping:
                m.status = "blocked"
                continue
            m.attempts += 1
            answer = crm.upsert(m.key, self.mapping[m.code], m.payload)
            m.status = ("synced" if answer == 200 else "conflict" if answer == 409 else
                        "retry" if m.attempts < self.max_attempts else "failed")
