# CRM

## What exists

The internal project contains a small follow-up CRM. It answers four questions about a customer: what did we last discuss, what was the result, what is next, and when?

| Topic | Answer |
| --- | --- |
| Platform | Built into the project: FastAPI endpoints and SQLite tables |
| External CRM | None connected. The company's commercial CRM supplies Excel exports by hand, in one direction |
| Customer identity | The ERP customer code, matched exactly. Unknown codes are refused |
| Data from the ERP | Name, closed status, order history |
| Data back to the ERP | None |
| State | Built and tested in the earlier web application. Never deployed |

Rules carried into this repository:

- Contacts are added, never edited or deleted.
- A customer has at most one current follow-up. It is set explicitly and never guessed from a note.
- A closed account can have history, but not a sales follow-up.
- No record means "unknown", not "never contacted".
- Records are not used to compare employees.

## API in this repository

Start it with `uvicorn pipeline.crm.api:app`. It loads the synthetic customers and contacts.

| Request | Purpose |
| --- | --- |
| `GET /customers/{code}` | Contact history and current follow-up |
| `GET /followups` | All follow-ups by due date |
| `POST /customers/{code}/interactions` | Add a contact, optionally with a follow-up |
| `PUT /customers/{code}/followup` | Set or replace the follow-up |
| `DELETE /customers/{code}/followup` | Close it; history is kept |

Errors: `404` unknown customer, `409` closed account, `422` invalid value.

## Outreach status

This part was added for the demo. "Reactivated" is derived from both systems: a contact after 300 or more days without an order, then a new ERP order. Nobody can set it by hand, and it does not prove that the contact caused the order.

## Proposal: sync to an external CRM

[`sync_proposal.py`](../pipeline/crm/sync_proposal.py) shows how follow-ups could be sent to an external CRM. It is a design, tested only against a mock.

| Situation | Behavior |
| --- | --- |
| Reply lost after saving | Sent again with the same key; no second task |
| CRM unavailable | Up to three attempts, then marked failed |
| Task changed in the CRM | Stops and waits for a person |
| Customer not mapped | Blocked; no guess by name |
