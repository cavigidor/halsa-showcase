# Business rules

Every threshold is a demo value defined in [`pipeline/params.py`](../pipeline/params.py).

## Sales

- **Net amount** = gross amount minus discounts.
- **Customer** = the account that ordered. If it is empty, the invoice account is used. Codes are compared exactly and never trimmed.
- **Orders** are distinct order documents. A return lowers revenue but is not an order.
- **Average order value** = net revenue ÷ orders.
- **Comparisons** use the same calendar dates one year earlier. 29 February compares with 28 February.

## Customer segments

| Segment | Rule |
| --- | --- |
| Active | Ordered this year and within the last 120 days |
| New | First order within the last 240 days |
| Recently inactive | Ordered this year, then nothing for more than 120 days |
| Dormant | Ordered before, but nothing this year |
| Closed | Marked closed in the ERP |

## Win-back

A dormant customer qualifies with at least ₺150,000 net over the previous five years. A **strong year** has ₺60,000 or more.

| Tier | Rule |
| --- | --- |
| 1 | Three or more strong years |
| 2 | Two strong years |
| 3 | One strong year, within the last two years |

Customers are ordered by tier, then by five-year purchases.

## Product suggestions

1. **Reorder:** the products this customer spent most on that are still active and in stock.
2. **Assortment gap:** a product group the customer never bought, although active customers who buy one of its groups often buy it too.

For a pair of groups A and B among customers active in the last 365 days:

- confidence = customers who bought both ÷ customers who bought A
- lift = confidence ÷ share of all active customers who bought B

A pair counts only with at least 12 buyers of each group, 8 joint buyers, confidence of 50% and lift of 1.15. Confidence describes other customers. It is not the chance that this customer will buy.

## Data problems

| Problem | Result | Handling |
| --- | --- | --- |
| Same line identity twice | Corrected | One copy is kept |
| Ordering customer empty | Corrected | Invoice account is used |
| Same content, different identity | Flagged | Both are published; a person checks |
| API and Excel totals differ | Flagged | API value is published with its source |
| Amount missing | Cannot be determined | Held; never treated as zero |
| Code differs by a space | Cannot be determined | Held; the likely match is shown |
| Unknown customer | Cannot be determined | Held |
| Impossible date | Cannot be determined | Held |
| Foreign currency without a rate | Cannot be determined | Held in its own currency |

## Stock and balances

- **Months of cover** = stock on hand ÷ average monthly sales over 12 months. Without sales, cover is unknown.
- **Invoice age** counts days since the invoice date. It does not show whether a payment is late, because payment terms are not in the source. No overdue amount is shown.
