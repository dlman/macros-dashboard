# Macros Dashboard

Personal nutrition, weight, sleep, and training dashboard built as a static multi-file app for GitHub Pages.

## Structure

- `index.html`: dashboard shell and markup
- `styles.css`: all dashboard styling
- `js/data.js`: raw nutrition and sleep datasets
- `js/core.js`: shared state, helpers, and analytics logic
- `js/charts.js`: chart setup and chart update logic
- `js/growth.js` and `js/growth-ui.js` handle the Build overview, check-ins and composition scenarios.
- `js/accuracy.js` records forecasts and compares them with later scale readings and DXA reports.
- `js/interactions.js`: UI wiring, exports, settings, and initialization

## Local Use

Open `index.html` in a browser.

## Build overview

The cut ended on December 29, 2026. December 29–31 are maintenance days, with a DXA scheduled for December 31. Build starts January 1, 2027. The violet band on the hero chart marks maintenance. The chart can show the scheduled dates before the next sync without adding weigh-ins or counting partial days.

Auto follows the local calendar when the selected range includes the latest log. Historical ranges use the phase on their last date. Choose Cut, Maintenance or Build to review a phase manually. The Build review uses completed days through the range cutoff and excludes pre-2027 days once Build starts.

Use **Plan & check-ins** to edit the surplus and gain range, record waist and a reference lift at consistent reps, and enter completed DXA reports from December 31, 2026 onward. The first such scan anchors progress. Enter the report’s total mass, body fat percentage and lean mass excluding bone. The model derives bone mass as the remainder. Entries live in this browser’s local storage and won’t sync across devices. Keep the original reports.

The initial plans are editable examples. Maingain starts at +25 kcal/day and 0–0.10 lb/week. Lean bulk starts at +100 kcal/day and 0.10–0.30 lb/week. The daily band is ±100 kcal around current estimated maintenance plus the chosen offset. Food and alcohol both count. Cumulative balance compares logged intake with historical maintenance for the range. Projections hold intake and maintenance constant and use the existing 3,500 kcal/lb approximation. Weight ranges vary maintenance, with ±150 kcal/day as a fallback when a range is unavailable.

The weekly review is advisory. It compares first and last weekly means across 28 days and checks both 14-day halves independently. Each week needs six intake days and four weights. Stale logs, historical views, vacation, diet breaks, conflicting trends and intake outside the target band trigger Hold. Marked shifts in activity or recovery can also pause changes. Missing check-ins reduce confidence. Suggestions move the offset by up to 50 kcal/day within the 0–300 range. They never edit saved targets. The thresholds and confidence labels are planning heuristics.

## Scoring across phases

**Progress → Daily Heatmap** shows one calendar year at a time. It opens on the year at the end of your selected range. Year buttons appear automatically once completed logs span multiple years. Switching years keeps your metric and the dashboard date range. If the selected year falls entirely outside that range, the heatmap shows its logged months at full brightness.

Through December 28 the calorie score uses the Cut food cap. The Cut heatmap shows effective intake against maintenance. December 29–31 use estimated maintenance with no surplus. From January 1 the saved Build offset applies. Both maintenance and Build score food plus estimated alcohol within ±100 kcal of the applicable target. The weekly planner reduces suggested food when you add drinks and preserves manual food entries. Steps affect estimated burn independently.

Maintenance weigh-ins are shown without a pace score. The Build weight heatmap compares two consecutive seven-day averages against your chosen pace, adjusting for creatine water. It needs a weigh-in on the selected day and at least four in each week.

Build plan changes take effect on the day you save them or January 1, 2027, whichever is later. Starting December 29 this browser remembers each day's maintenance estimate when you open the dashboard. For days without a saved estimate, the dashboard reconstructs it from earlier completed logs. Later corrections to those logs can change reconstructed targets. The overview picker only changes the preview.

## Forecast accuracy

Open **Progress → Forecast accuracy**. The first eligible visit each Monday–Sunday week saves a forecast at the last seven days’ average intake including drinks. It needs at least five intake logs, four weigh-ins in the trailing week of the latest weight and a log and weigh-in within three days. You can also choose **Track Build plan** in Overview or **Track scenario** in Explore. Use a range ending at the latest completed log. Saved forecasts stay in this browser. Clearing site data removes them.

Weight checks use 30, 60 or 90 days from the starting measurement, or the selected scenario duration. The forecasted change is added to the original seven-day home scale mean and compared with a later seven-day mean with at least four weigh-ins. The range reflects uncertainty in maintenance alone. Actual intake differences require 80% log coverage. A change in intake can contribute to forecast error.

Body fat and lean mass projections are saved for each possible scan date. Each report checks the most recent earlier forecast from the selected source that covers the scan date. Same-day forecasts are excluded. A later calibration never rewrites the saved prediction. Positive bias means predictions ran high. The three archived pre-scan Cut estimates are reported separately. Overlapping forecasts share measurements and are not independent.

## Composition scenarios

Explore adds +25, +100, +200 and +300 kcal/day scenarios to maintenance and the original presets. Each offsets food for the estimated drink calories. Change the food input to try any other surplus. The planner uses the selected horizon for all comparisons.

The starting gain assumption allocates 20% of tissue gain to fat-free mass plus 5 percentage points per weekly lifting day up to four and up to 10 points for protein consistency. Repeat DXAs at least 14 days apart with at least 1 lb of creatine-adjusted gain update this assumption separately from loss calibration. The model weights the difference between the observed and assumed share by squared gain, with a four-pound prior. The adjusted share stays within 5–70%. Weights alone cannot resolve recomposition. The central case assumes no exchange at stable weight. The outer cases vary the split and allow ±0.25 lb of equal lean-for-fat exchange per 30 days.

These illustrative coefficients have no validated individual prediction accuracy. Faster gain can increase fat gain, and hydration can change DXA lean readings. [Helms et al. on energy surpluses](https://pubmed.ncbi.nlm.nih.gov/37914977/) and [Bone et al. on DXA and fluid shifts](https://pubmed.ncbi.nlm.nih.gov/28410328/).

## Body fat calibration

Overview and Explore use a rolling weight trend anchored to the latest DXA. Progress also shows estimates from individual weigh-ins and a comparison of pre-scan forecasts with the measurements. The trend and the individual reading can differ. The new calibration applies from the December 5 scan forward. Earlier charts keep their historical assumptions.

For each completed interval the dashboard predicts body fat using only the preceding scans, records the miss, then updates the assumed fat-free share of adjusted weight loss. Only the change in modeled creatine water since the reference scan is removed. The correction is zero at the measured weight on the scan date and scales with loss. It does not change the weight-gain model.

The first three pre-scan estimates and their inputs are frozen in `DXA_FORECAST_HISTORY` in `js/core.js`. The revision on each entry identifies the original code and data. For a previous share `s`, original prediction `p`, and adjusted loss `x` as a percentage of the forecast weight, the replay at share `t` is `p + x × (t − s)`. The fit minimizes squared errors in percentage points, with one prior observation at 20% fat-free share and 5% adjusted loss. The fit is constrained to 5–40% fat-free share. Those choices stabilize a small sample. The range uses the original root mean squared error as a minimum margin and varies the share by that error divided by the square root of the summed squared loss percentages including the prior. It is a sensitivity range with no guaranteed coverage.

To include a scan in the shared dashboard, append a chronological entry to `BUILT_IN_SCANS` following `DXA_SCAN_DECEMBER`. Use the same-day home weight for `totalMass`, the reported percentage for `bodyFatPct`, and consistent fat, lean and bone masses. Keep rounded report values in the separate `reported…` fields. Use `state: 'scan'` for the same basis as December. The dashboard reconstructs the pre-scan forecast from earlier weigh-ins, excluding the new measurement and all later dates. Loss calibration stops at the build baseline and skips intervals without adjusted loss or at least three distinct weigh-in days in the preceding week. A skipped scan still anchors subsequent estimates. Run `python3 scripts/update_data_asset_version.py` and `python3 scripts/validate_dashboard_build.py` after edits.

## GitHub Pages

This repo is set up to publish the dashboard from the root `index.html` file on the `main` branch.

## Private Google Sheets Sync

Each nutrition sync saves the previous Pacific calendar day as the last completed day. The weekly planner can show today's food so far. Averages and maintenance calculations wait for a nutrition sync after midnight, even if the browser date changes or a steps update rebuilds the model. A low calorie count alone never excludes a day.

The Overview intake card compares food and drink calories against the latest available Bayesian maintenance estimate dated on or before the end of the selected entries. It shows the estimate date and leaves the comparison blank when no suitable model exists.

The repo now includes [scripts/sync_google_sheets.py](/Users/dickson/Desktop/macros-dashboard/scripts/sync_google_sheets.py) so we can pull private sheet data into [js/data.js](/Users/dickson/Desktop/macros-dashboard/js/data.js) without making the sheet public.

### Expected setup

- Share the sheet with a Google service account
- Provide either:
  - `GOOGLE_SERVICE_ACCOUNT_JSON`
  - or `GOOGLE_SERVICE_ACCOUNT_FILE`
- Provide `GOOGLE_SHEET_ID`

Optional tab names:

- `GOOGLE_SHEET_MACROS_TAB` default: `Macros`
- `GOOGLE_SHEET_MACROS_TABS` optional comma-separated list, for example `Jan Macros,Feb Macros,March Macros`
- `GOOGLE_SHEET_SLEEP_TAB` default: `Sleep`
- `GOOGLE_SHEET_STEPS_TAB` default: `Steps`

### Install dependencies

```bash
python3 -m pip install -r requirements-sync.txt
```

### Run locally

```bash
python3 scripts/sync_google_sheets.py
python3 update_bayes.py
```

If sleep or steps still come from another source, you can keep the current values already in [js/data.js](/Users/dickson/Desktop/macros-dashboard/js/data.js):

```bash
python3 scripts/sync_google_sheets.py --skip-sleep --skip-steps
python3 update_bayes.py
```

### Sheet header mapping

The script uses forgiving header aliases. The required macros columns are:

- `date`
- `protein`
- `carbs`
- `fat`
- `calories`

Optional macros columns:

- `weight`
- `lifting`
- `drinks`
- `notes`

Sleep and steps tabs are also alias-based, but should at least include `date` plus the expected metric columns for whichever tab you use.

If your workbook is split into monthly macro tabs like `Jan Macros`, `Feb Macros`, and `March Macros`, set `GOOGLE_SHEET_MACROS_TABS` instead of `GOOGLE_SHEET_MACROS_TAB`.

### Adding a new month

Existing tabs work without extra configuration. To add January 2027 or later months, publish only the intended Google Sheets tab as CSV and put its link in the repository Actions secret `MACROS_CSV_URLS_JSON`. For local runs set the environment variable of the same name. Replace the example link with your published link.

```json
{"2027-01":"https://docs.google.com/spreadsheets/d/e/EXAMPLE/pub?gid=123&single=true&output=csv"}
```

Keep each additional month as a separate `YYYY-MM` entry. A new tab with headers and no completed rows is skipped until its first entry. The sync rejects an empty replacement for an existing month. The secret keeps the link out of the repository, but anyone with a published link can access the tab and synced values are part of the public dashboard.

## Apple Health Steps Sync

The repo includes [scripts/sync_steps.py](/Users/dickson/Desktop/macros-dashboard/scripts/sync_steps.py) plus the GitHub Actions workflow `.github/workflows/sync-steps.yml` so Apple Health steps can be pushed into [js/data.js](/Users/dickson/Desktop/macros-dashboard/js/data.js) without a manual export/import step every day.

### What the workflow accepts

You can trigger the workflow in either mode:

- Single day:
  - `date`
  - `steps`
  - optional `urevo_steps` and `urevo_distance_mi`; these are treated as a subset of total steps at 12% incline
- Backfill payload:
  - `payload_json`
  - JSON object or array of `{ "date": "YYYY-MM-DD", "steps": 12345, "inclineSteps": 3500, "inclineDistanceMi": 0.95 }`

If both are provided, the payload rows are merged first and the single-day row is merged after that.

### Local examples

```bash
python3 scripts/sync_steps.py --date 2026-04-21 --steps 8450
python3 scripts/sync_steps.py --date 2026-11-08 --steps 7620 --incline-steps 3489 --incline-distance-mi 0.932
python3 scripts/sync_steps.py --payload-json '[{"date":"2026-04-20","steps":7544},{"date":"2026-04-21","steps":8450}]'
python3 scripts/sync_steps.py --apple-health-export "/path/to/apple_health_export/export.xml" --preferred-source UREVO --start-date 2026-01-01
python3 update_bayes.py js/data.js
```

### Apple Shortcut → GitHub Actions

The workflow name is `sync-steps.yml`.

GitHub API endpoint:

```text
POST https://api.github.com/repos/<owner>/<repo>/actions/workflows/sync-steps.yml/dispatches
```

Headers:

- `Authorization: Bearer <GH_PAT>`
- `Accept: application/vnd.github+json`
- `Content-Type: application/json`

Single-day request body:

```json
{
  "ref": "main",
  "inputs": {
    "date": "2026-04-21",
    "steps": "8450",
    "urevo_steps": "3500",
    "urevo_distance_mi": "0.95"
  }
}
```

Backfill request body:

```json
{
  "ref": "main",
  "inputs": {
    "payload_json": "[{\"date\":\"2026-04-20\",\"steps\":7544},{\"date\":\"2026-04-21\",\"steps\":8450}]"
  }
}
```

The workflow then:

1. merges the steps into `js/data.js`
2. rebuilds Bayesian artifacts
3. validates the dashboard
4. commits and pushes if anything changed

UREVO rows imported from Apple Health exports default to 12% incline. The dashboard keeps the raw step count for display and adds the ACSM vertical walking cost to activity and TDEE calculations. For daily Shortcut syncs, sum UREVO-source steps and walking/running distance separately and pass them in the two optional UREVO inputs above.
