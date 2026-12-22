"""Every threshold used by the demo, in one place.

These are demonstration values chosen for the synthetic dataset. They are not the thresholds used by the company.
"""
from datetime import date

BASELINE_ASOF = date(2026, 10, 31)      # what the dashboard shows before the simulated refresh
BATCH_ASOF = date(2026, 11, 30)         # what it shows afterwards
CRM_TODAY = date(2026, 12, 1)           # the fixed "today" of the CRM demo

# Customer lifecycle
INACTIVE_DAYS = 120                     # ordered this year, but not within this many days
NEW_DAYS = 240                          # first ever order within this many days
TREND_BAND = 0.10                       # within +/-10 % of last year is "stable"

# Win-back qualification
STRONG_YEAR = 60_000                    # a year with at least this much net revenue is a "strong" year
WINBACK_MIN_TOTAL = 150_000             # minimum net revenue over the five previous years
DECLINE_ALERT = -0.30                   # year-to-date drop that puts an active account in the daily queue
DECLINE_MIN_PRIOR = 60_000

# Product-group association (assortment gaps)
WINDOW_DAYS = 365
MIN_SOURCE_BUYERS = 12
MIN_TARGET_BUYERS = 12
MIN_PAIR_BUYERS = 8
MIN_CONFIDENCE = 0.50
MIN_LIFT = 1.15
MAX_REORDER = 4
MAX_GAPS = 2

# B2B, inventory
B2B_WINDOW_DAYS = 365
SLOW_DAYS = 120

AS_JSON = {
    "baselineAsof": BASELINE_ASOF.isoformat(), "batchAsof": BATCH_ASOF.isoformat(), "crmToday": CRM_TODAY.isoformat(),
    "inactiveDays": INACTIVE_DAYS, "newDays": NEW_DAYS, "trendBand": TREND_BAND, "strongYear": STRONG_YEAR,
    "winbackMinTotal": WINBACK_MIN_TOTAL, "declineAlert": DECLINE_ALERT, "declineMinPrior": DECLINE_MIN_PRIOR,
    "windowDays": WINDOW_DAYS, "minSource": MIN_SOURCE_BUYERS, "minTarget": MIN_TARGET_BUYERS,
    "minPair": MIN_PAIR_BUYERS, "minConfidence": MIN_CONFIDENCE, "minLift": MIN_LIFT, "maxReorder": MAX_REORDER,
    "maxGaps": MAX_GAPS, "b2bWindowDays": B2B_WINDOW_DAYS, "slowDays": SLOW_DAYS,
}
