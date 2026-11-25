# Halsa architecture

## Offline reports

```mermaid
flowchart LR
    Excel["ERP Excel exports<br/>Stock, sales, optional account aging"] --> Import["Python import and workbook checks<br/>pandas / openpyxl"]
    Import --> Metrics["Deterministic calculations<br/>Customer and product grouping, period comparisons, distinct orders"]
    Registration["B2B registration export"] --> Match["B2B variant<br/>Exact-code matching and sales-channel reconciliation"]
    Import --> Match
    Metrics --> Build["Report generation<br/>HTML, CSS, JavaScript and embedded data"]
    Match --> Build
    Build --> Browser["Open the report locally<br/>Search, filters, sorting and customer detail"]
```

The classic generator checks that the selected local workbooks are readable and match their intended inputs. The underlying report reads sales lines with pandas, parses dates and numeric columns, and aggregates by customer and period. Customer details summarize product purchasing history. The renderer embeds the results and browser interactions in the generated HTML file.

Sales use the order-source customer code when present and fall back to the customer-account code when it is absent. The B2B variant retains the invoice account separately for reconciliation. Registration uses an exact match to the order-source code. A whitespace-only match or an invoice-account-only match is flagged for review. Channel evidence comes from the sales export. A missing registration export leaves registration unknown, and unverified channel data leaves the corresponding B2B measures unknown. Each row's **İzahat** describes its status.

Growth comparisons use comparable sales periods. Win-back candidates are derived from prior purchasing and subsequent inactivity. Order size uses distinct order document identifiers. The classic workflow preserves its historical parsing and calculations, including defaulting some numeric fields to zero. The newer validation paths explicitly distinguish missing and ambiguous values from confirmed zeros.

## Local FastAPI application

```mermaid
flowchart LR
    Workbooks["Private Excel workbooks"] --> Intake["Workbook intake and source validation"]
    Intake --> Revision["Accepted source revision<br/>File fingerprints and validation evidence"]
    Revision --> Reports["Python calculations and report generation"]
    Reports --> FastAPI["FastAPI<br/>Session and route-level access"]
    FastAPI --> Browser["Authorized browser"]
    FastAPI <--> SQLite["Local SQLite<br/>Workflow and review state"]
```

The backend validates workbook structure and records source fingerprints. Workbook checks can distinguish formulas with missing cached values from blank cells, and verification evidence is tied to the source revision behind a displayed result. This allows the app to withhold a value when the required evidence is absent or stale. Local Excel files remain the analytical source, while SQLite stores operational records such as actions, review history, and upload metadata.

Browser sessions and route permissions restrict access to the application and to sensitive account-level results. Workbook uploads and changes to operational state require the appropriate owner role. These features depend on the running backend. A previously generated offline report opens directly as a local file and depends on how that file is shared.

The portfolio demo illustrates the report interactions with fictional records. Its browser-side summaries use a simplified dataset and two adjacent quarters. The three Python examples demonstrate related techniques with their own small synthetic test fixtures.
