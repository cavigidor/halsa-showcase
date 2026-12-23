# Architecture

This page describes the internal project and how this repository represents it. For the rules behind the figures, see [business rules](BUSINESS_RULES.md).

## From business problem to tool

| Business question | What was built |
| --- | --- |
| Which good customers have stopped buying? | Win-back tiers based on past years, with closed accounts removed |
| What did they use to buy? | Purchase history by year and product inside each row |
| Who is registered for B2B but does not use it? | Registration and order evidence matched by exact code |
| Is this number right? | Source file, date and validation result behind each figure |

Feedback changed the design. The first B2B view had four separate call lists. After a review with the business, they became one table with a plain explanation in each row. That is the current version. Interface text, instructions and questionnaires for users are in Turkish.

## Internal project

### Current: the monthly report

Python reads the ERP's stock, sales and customer exports, computes the metrics with pandas, and writes one HTML file with its data, styles and scripts inside. It opens offline in a browser. There is no server to maintain.

### In review: ERP API as the source

A read-only adapter can take over from most of the exports:

- The client can only send GET requests. It stays below the rate limit, waits when the server returns 429, and stops at once on 401 or 403.
- Orders are fetched in date ranges that do not overlap. Each range is stored only when it is complete, so an interrupted run resumes without gaps.
- Every line has a unique identity, checked within and across pages. Stored files carry checksums.
- API records and Excel rows become the same record, so the calculations do not depend on the source.
- A reconciliation compares both sources and separates confirmed differences, probable timing effects and unexplained cases.

Some fields have no confirmed ERP source yet and still come from Excel or an external list. The work is not merged or deployed, and nothing refreshes on a schedule.

### Earlier: the web application

A FastAPI application with SQLite for its own state: validated file upload, role-based access, Customer 360, a daily sales queue, a follow-up CRM and a data quality center. A new data version was published completely or not at all. It was tested but never deployed. The simpler monthly report replaced it.

## This repository

```mermaid
flowchart TB
    subgraph Python["pipeline/ (Python)"]
        S["synth.py<br/>fictional data"] --> E["erp_api.py<br/>client and mock ERP"]
        E --> Q["sources.py, quality.py<br/>normalize and validate"]
        Q --> K["reconcile.py, publish.py<br/>compare, then publish all or nothing"]
        K --> M["metrics.py, recommend.py<br/>b2b.py, operations.py"]
        M --> C["crm/<br/>service, API, sync proposal"]
        M --> T["control_totals.json"]
        S --> D["dataset.js"]
    end
    subgraph Browser["demo/ (JavaScript)"]
        D --> J["engine.js<br/>the same rules"]
        J --> P["pages.js, ui.js, app.js"]
    end
    T -. "tests compare" .-> J
```

- **`engine.js` repeats the Python rules** so the demo can recalculate after a refresh without a server. `tests/engine.test.cjs` compares both sides before and after the refresh.
- **The demo is static.** What a visitor enters stays in the browser tab's session storage.
- **Text is escaped by default.** All page markup goes through one template function, and a test enters HTML into a CRM note to prove it.

## Simplifications

| Internal project | Here |
| --- | --- |
| ERP vendor field names, about 40 columns per table | A small invented schema |
| Decimal amounts | Whole lira |
| Foreign-currency lines stay in the report, marked provisional | Held out of lira totals |
| Repeated line identities stop the extraction | Exact repeats are removed and logged; conflicting ones stop it |
| Internal business thresholds | Demo values in [`params.py`](../pipeline/params.py) |
