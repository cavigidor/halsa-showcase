# Halsa | ERP Analytics, Customer Intelligence & CRM Integration

**[Open the interactive demo](https://cavigidor.github.io/halsa-showcase/)** (no sign-in, runs in your browser, synthetic data only)

Halsa is a stationery wholesaler in Türkiye. Its sales, stock, customer and balance data sat in separate ERP exports that people compared by hand in Excel. I built the tools that turn those records into checked figures, a ranked list of customers to call, and planned follow-ups.

[![Executive overview with revenue, customers, orders, B2B share, a monthly chart and win-back opportunities](docs/images/overview.png)](https://cavigidor.github.io/halsa-showcase/)

## The problem and what changed

| Before | With Halsa |
| --- | --- |
| Monthly reports rebuilt by hand from several spreadsheets | One command produces the full report from the ERP exports |
| Hard to see which good customers had stopped buying | Dormant customers ranked by documented rules, with the reason shown |
| Sales calls started without a purchase history | Customer profile with past products and what to offer |
| B2B registrations and B2B orders lived in different lists | One table that shows who is registered, who buys, and what to check |
| Data errors could enter a report unnoticed | Every problem record is corrected, flagged or held, with a reason |

## See it in five minutes

The demo has a **9-step walkthrough** that follows one month of data from the ERP to a sales call:

1. Load November from a mock ERP. It hits a rate limit and recovers.
2. Check the records: 145 received, 134 published, 6 held, 2 duplicates removed, 3 out of scope.
3. Compare the figures before and after.
4. Open a customer who used to buy well and has ordered nothing this year.
5. Review what they bought, how often, and when they stopped.
6. Choose products to offer. Each one states why it is suggested.
7. Plan the follow-up.
8. Record what the customer said.
9. See the outreach status, joined to later ERP orders.

| Choose what to offer | Plan and track the follow-up |
| --- | --- |
| [![Win-back page: why the customer was chosen, products to offer with reasons, and a follow-up form](docs/images/win-back.png)](docs/images/win-back.png) | [![CRM page: follow-up counts, today's queue and recent contacts](docs/images/crm.png)](docs/images/crm.png) |
| **Load from the ERP** | **Catch bad records** |
| [![ERP refresh: stages from extract to publish and a request log with one 429](docs/images/erp-refresh.png)](docs/images/erp-refresh.png) | [![Data quality page: record balance and an inspected issue](docs/images/data-quality.png)](docs/images/data-quality.png) |

More: [customer profile](docs/images/customer-360.png), [B2B tracking](docs/images/b2b-tracking.png), [phone layout](docs/images/mobile.png).

## What it covers

- **Executive overview:** revenue, purchasing customers, orders, average order value, B2B share, growth and decline. Filter by date and representative; select a month to drill down.
- **Customer intelligence:** segments, search, and a full profile with every order and product.
- **Win-back:** fixed tiers and product suggestions based on counts from order history. This is not machine learning.
- **CRM:** contact history, one current follow-up per customer, a daily queue and outreach results.
- **B2B tracking:** exact-code matching between registrations and orders, with near matches sent to a person.
- **Inventory and finance:** months of stock cover, excess stock and its likely buyers, balances by invoice age.
- **Data quality:** nine kinds of problem, and an order-by-order comparison of the ERP API with the Excel export.

## Architecture

```mermaid
flowchart LR
    X["ERP Excel exports"] --> N["Normalize to one record format"]
    A["Mikro ERP, read-only API<br/>(built and tested, in review)"] --> N
    R["B2B registration list"] --> B["B2B matching"]
    N --> V["Validate and reconcile"]
    V --> M["Business metrics<br/>Python and pandas"]
    V --> B
    M --> D["Interactive report"]
    B --> D
    M --> O["Win-back list and<br/>sales opportunities"]
    O --> C["Built-in follow-up CRM<br/>FastAPI and SQLite<br/>(built and tested, earlier app)"]
    C -. "design proposal" .-> E["External CRM"]
```

Data flows one way. Nothing writes to the ERP. The CRM module stores follow-ups under the ERP customer code; it is part of the project, not a connection to a commercial CRM. [Architecture in detail](docs/ARCHITECTURE.md)

## What is real, simulated and planned

| Status | Part |
| --- | --- |
| **In the current monthly report** | Growth and decline, order size, win-back tiers, B2B tracking, reorder and excess stock. The report is a private offline HTML file generated with Python. |
| **Built and tested, in review** | Read-only ERP API extraction, normalization and reconciliation. Not merged or deployed. |
| **Built and tested, earlier web app** | Customer 360, daily sales queue, follow-up CRM, product-group associations, data quality center, invoice aging. Never deployed; the monthly report replaced it. |
| **Added for this demo** | Overview layout, product suggestions for dormant customers with a stock check, outreach results, the walkthrough. |
| **Design proposal** | Sync to an external CRM. |

The same labels appear on each page of the demo.

## How the figures are checked

- **Every record is accounted for.** Received = published + held + duplicates + out of scope. If this does not balance, nothing is published.
- **Three outcomes stay separate:** corrected by a documented rule, flagged for a person, or impossible to determine. A missing amount is never treated as zero.
- **A failed refresh changes nothing.** The previous complete data stays in place.
- **Two independent calculations.** Python and the browser compute the same figures, and the tests compare both with [control totals](data/synthetic/control_totals.json).

## Technology

Python, pandas, openpyxl, FastAPI, SQLite, JavaScript, HTML and CSS, Playwright, GitHub Actions. The demo page has no runtime dependencies and makes no network requests to other services.

## Run it

Open [`demo/index.html`](demo/index.html) in a browser. To run the Python pipeline and the tests:

```sh
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m pipeline.build               # generate the data and control totals
python -m unittest discover -s tests   # pipeline, CRM and API tests
uvicorn pipeline.crm.api:app           # try the CRM API at http://127.0.0.1:8000/docs

npm ci && npx playwright install chromium
npm test                               # browser engine against the control totals
npm run test:browser                   # walkthrough, filters, layouts, console errors
```

| Folder | Contents |
| --- | --- |
| [`pipeline/`](pipeline) | ERP client, validation, reconciliation, metrics, recommendations, CRM service |
| [`demo/`](demo) | The interactive demo |
| [`examples/`](examples) | Three short standalone examples |
| [`tests/`](tests) | Python, engine and browser tests |
| [`docs/`](docs) | [Architecture](docs/ARCHITECTURE.md), [business rules](docs/BUSINESS_RULES.md), [CRM](docs/CRM.md) |

## Data and privacy

All data here is **synthetic**. A script generates every customer, product, person, price and transaction from a fixed seed. Nothing was copied, sampled or anonymized from real records, the thresholds are demo values, and no figure is a Halsa result. The company's application, data and internal documents stay private. The code in this repository was written for the showcase and follows the same approach with simplified schemas.
