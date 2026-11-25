# Halsa | ERP analytics for stationery wholesale

I built Python reporting workflows and interactive dashboards for a stationery wholesaler in Türkiye. The work brings separate Excel exports into a consistent view of customer purchasing, sales, stock, and B2B registration. It replaces repeated spreadsheet work with repeatable calculations and browser-based reports.

**This portfolio demo uses entirely synthetic data.** All names, products, dates, and amounts shown are illustrative. The internal application and its data are private.

![Halsa synthetic dashboard overview showing net sales, orders, buying accounts, average order value, and monthly sales](docs/images/dashboard-overview.png)

| B2B tracking | Customer insights |
| --- | --- |
| [![Synthetic B2B tracking table with registration status, filters, and İzahat](docs/images/b2b-tracking.png)](docs/images/b2b-tracking.png) | [![Synthetic customer sales comparisons with growth, decline, and average order value](docs/images/customer-insights.png)](docs/images/customer-insights.png) |

## What the project does

- **Customer growth and decline.** Compare net sales across comparable trading periods and drill into purchasing history by customer and product.
- **Win-back analysis.** Surface previously active customers whose purchasing has lapsed so the team can review their histories and prioritize outreach.
- **Average order value.** Divide net sales by distinct order documents, so a multi-line order contributes one order to the denominator.
- **B2B reconciliation.** Compare registration and sales-channel evidence by customer code. The B2B table is searchable, and its **İzahat** (explanation) column describes each case and can be filtered.
- **Validation and provenance.** Check workbook structure and track which source revision supports a result. The newer workflow can withhold conclusions when fields are missing or the evidence is ambiguous.

## How it works

The original **offline report** uses Python, pandas, and openpyxl to load Excel exports, group sales by customer, period, and product, and generate a self-contained HTML report. The browser uses embedded CSS and JavaScript for tables, search, sorting, and filters. A separate variant adds the B2B reconciliation view.

The **local backend application** uses FastAPI for validated workbook intake, dashboard delivery, and permissioned data access. It uses SQLite for operational state such as follow-up status and validation records. [Architecture and data flow](docs/ARCHITECTURE.md)

## Run the demo and examples

Clone this repository and open [demo/index.html](demo/index.html) in your browser. The three views work offline with the included [synthetic scenario](data/synthetic/scenario.js).

The [Python examples](examples/) are adapted illustrations with simplified schemas and independently written code. They cover Excel validation, customer-level aggregation, and code-based B2B matching.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
```

To regenerate the screenshots and exercise the dashboard in Chromium from the repository root:

```sh
npm install --no-save --no-package-lock playwright
npx playwright install chromium
node demo/capture-screenshots.cjs
```
