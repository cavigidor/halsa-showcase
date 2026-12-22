"""CRM rules, HTTP behaviour and the external-sync proposal."""
import unittest
from datetime import date

from fastapi.testclient import TestClient

from pipeline.crm.api import create_app
from pipeline.crm.service import Crm, CrmError, daily_queue, outreach_status
from pipeline.crm.sync_proposal import MockCrm, Outbox

CUSTOMERS = [{"code": "C-1", "closed": False}, {"code": "C-2", "closed": True}]
TODAY = date(2026, 12, 1)


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.crm = Crm(CUSTOMERS, TODAY)

    def refused(self, status, code, call, *args, **kwargs):
        with self.assertRaises(CrmError) as caught:
            call(*args, **kwargs)
        self.assertEqual((caught.exception.status, caught.exception.code), (status, code))

    def test_history_is_append_only_and_newest_first(self):
        self.crm.log("C-1", on="2026-11-01", channel="phone", outcome="No answer")
        self.crm.log("C-1", on="2026-11-20", channel="visit", outcome="Wants samples")
        self.assertEqual([x["outcome"] for x in self.crm.interactions("C-1")], ["Wants samples", "No answer"])

    def test_a_contact_never_creates_a_followup_by_itself(self):
        self.crm.log("C-1", on="2026-11-01", channel="phone", next="Call again")
        self.assertIsNone(self.crm.followup("C-1"))

    def test_one_current_followup(self):
        self.crm.set_followup("C-1", due="2026-11-30")
        self.assertEqual(self.crm.followup("C-1")["state"], "overdue")
        self.crm.set_followup("C-1", due="2026-12-05", next="Send quote")
        self.assertEqual([(x["due"], x["state"]) for x in self.crm.followups()], [("2026-12-05", "planned")])
        self.crm.clear_followup("C-1")
        self.assertEqual(self.crm.followups(), [])

    def test_validation(self):
        self.refused(404, "customer_not_found", self.crm.log, "C-1 ", on="2026-11-01", channel="phone")
        self.refused(422, "contact_in_future", self.crm.log, "C-1", on="2026-12-02", channel="phone")
        self.refused(422, "invalid_date", self.crm.log, "C-1", on="2026-02-30", channel="phone")
        self.refused(422, "outcome_too_long", self.crm.log, "C-1", on="2026-11-01", channel="phone", outcome="x" * 121)

    def test_closed_account(self):
        self.crm.log("C-2", on="2026-11-01", channel="phone")
        self.refused(409, "customer_closed", self.crm.set_followup, "C-2", due="2026-12-05")
        self.crm.set_followup("C-2", due="2026-12-05", purpose="collection")

    def test_refused_followup_leaves_no_contact_behind(self):
        self.refused(409, "customer_closed", self.crm.log, "C-2", on="2026-11-01", channel="phone",
                     followup={"due": "2026-12-05"})
        self.assertEqual(self.crm.interactions("C-2"), [])

    def test_outreach_status_needs_both_systems(self):
        self.assertEqual(outreach_status(["2025-01-01"], [], None), "no_record")
        self.assertEqual(outreach_status(["2025-01-01"], ["2026-05-01"], None), "contacted")
        self.assertEqual(outreach_status(["2025-01-01"], ["2026-05-01"], "today"), "followup_today")
        self.assertEqual(outreach_status(["2025-01-01", "2026-05-20"], ["2026-05-01"], "today"), "reactivated")
        self.assertEqual(outreach_status(["2026-04-01", "2026-05-20"], ["2026-05-01"], None), "contacted")

    def test_queue_has_one_card_per_customer_and_respects_planned_dates(self):
        cards = daily_queue([{"code": "A", "state": "today"}, {"code": "B", "state": "planned"}],
                            [{"code": "A"}, {"code": "B"}, {"code": "C"}], [{"code": "C"}, {"code": "D"}])
        self.assertEqual([(c["code"], c["reason"]) for c in cards], [("A", "followup"), ("C", "winback"), ("D", "decline")])


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.http = TestClient(create_app(Crm(CUSTOMERS, TODAY)))

    def test_log_and_read_back(self):
        sent = self.http.post("/customers/C-1/interactions", json={
            "on": "2026-12-01", "channel": "phone", "outcome": "Wants a quote", "followup": {"due": "2026-12-04"}})
        self.assertEqual(sent.status_code, 201)
        got = self.http.get("/customers/C-1").json()
        self.assertEqual(got["coverage"], "incomplete")
        self.assertEqual((got["interactions"][0]["outcome"], got["followup"]["state"]), ("Wants a quote", "planned"))

    def test_errors(self):
        self.assertEqual(self.http.get("/customers/none").status_code, 404)
        self.assertEqual(self.http.put("/customers/C-2/followup", json={"due": "2026-12-04"}).status_code, 409)
        self.assertEqual(self.http.put("/customers/C-1/followup", json={"due": "2026-12-04", "x": 1}).status_code, 422)


class SyncProposalTests(unittest.TestCase):
    def box(self, *codes):
        box = Outbox({"C-1": "ext-1", "C-2": "ext-2"})
        for code in codes:
            box.add(code, 1, {"due": "2026-12-04"})
        return box

    def states(self, box):
        return [m.status for m in box.messages.values()]

    def test_lost_response_does_not_create_a_second_task(self):
        box, crm = self.box("C-1"), MockCrm({1: "lost"})
        box.flush(crm)
        self.assertEqual(self.states(box), ["retry"])
        box.flush(crm)
        self.assertEqual((self.states(box), len(crm.tasks)), (["synced"], 1))

    def test_retries_are_limited(self):
        box, crm = self.box("C-1"), MockCrm({1: 503, 2: 503, 3: 503})
        for _ in range(5):
            box.flush(crm)
        self.assertEqual((self.states(box), crm.requests), (["failed"], 3))

    def test_conflict_and_unmapped_wait_for_a_person(self):
        box, crm = self.box("C-1", "C-3"), MockCrm({1: 409})
        box.flush(crm)
        box.flush(crm)
        self.assertEqual((self.states(box), crm.requests, crm.tasks), (["conflict", "blocked"], 1, {}))

    def test_same_version_is_queued_once(self):
        box = self.box("C-1", "C-1")
        self.assertEqual(len(box.messages), 1)


if __name__ == "__main__":
    unittest.main()
