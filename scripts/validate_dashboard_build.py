#!/usr/bin/env python3
"""
Pre-publish validation for generated dashboard artifacts.

This keeps the sync/build pipeline from pushing a broken js/data.js or
syntax-invalid app bundle to GitHub Pages.
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

PY_FILES = [
    ROOT / "update_bayes.py",
    ROOT / "scripts" / "test_update_bayes.py",
    ROOT / "scripts" / "test_drink_parser.py",
    ROOT / "scripts" / "test_sync_google_sheets.py",
    ROOT / "scripts" / "test_sync_steps.py",
    ROOT / "scripts" / "test_sync_whoop.py",
    ROOT / "scripts" / "test_asset_versions.py",
    ROOT / "scripts" / "sync_google_sheets.py",
    ROOT / "scripts" / "sync_steps.py",
    ROOT / "scripts" / "sync_whoop.py",
    ROOT / "scripts" / "dev_sync.py",
    ROOT / "scripts" / "update_data_asset_version.py",
    ROOT / "scripts" / "validate_dashboard_build.py",
]

JS_FILES = [
    ROOT / "js" / "data.js",
    ROOT / "js" / "core.js",
    ROOT / "js" / "weekly-planning.js",
    ROOT / "js" / "weekly-planning-ui.js",
    ROOT / "js" / "charts.js",
    ROOT / "js" / "growth.js",
    ROOT / "js" / "growth-ui.js",
    ROOT / "js" / "accuracy.js",
    ROOT / "js" / "interactions.js",
]


def run_check(cmd: list[str], label: str) -> None:
    print(f"\n▶ {label}")
    result = subprocess.run(cmd, cwd=ROOT)
    if result.returncode != 0:
        raise SystemExit(result.returncode)
    print(f"✓ {label}")


def validate_data_footer() -> None:
    path = ROOT / "js" / "data.js"
    src = path.read_text(encoding="utf-8")

    required_snippets = [
        "const data = {",
        "const sleepData = [",
        "const stepsData = [",
        "const recoveryData = [",
        "const vacationDates = [",
        "window.dashboardData = { data, sleepData, stepsData, recoveryData, vacationDates };",
        "})();",
    ]
    missing = [snippet for snippet in required_snippets if snippet not in src]
    if missing:
        raise SystemExit(f"Missing required data.js snippets: {missing}")

    bayes_starts = src.count("// BAYES_START")
    bayes_ends = src.count("// BAYES_END")
    if bayes_starts != bayes_ends:
        raise SystemExit(f"Mismatched BAYES markers: {bayes_starts} starts vs {bayes_ends} ends")

    bad_footer = re.search(
        r"window\.dashboardData\s*=\s*\{ data, sleepData, stepsData, recoveryData(?:, vacationDates)? \};\s*\}\s*// BAYES_START",
        src,
    )
    if bad_footer:
        raise SystemExit("Invalid data.js footer: stray closing brace before BAYES_START")

    required_bayes = ["tdeePosterior:", "tdeeTimeline:", "currentTDEE:", "backtest:", "scaleState:"]
    missing_bayes = [snippet for snippet in required_bayes if snippet not in src]
    if missing_bayes:
        raise SystemExit(f"Missing generated Bayesian fields: {missing_bayes}")
    if "gpWeightTrend:" in src:
        raise SystemExit("Obsolete Gaussian-process payload is still present")

    print("✓ data.js structural footer checks")


def main() -> None:
    print("Validating dashboard build artifacts...")
    for py_file in PY_FILES:
        run_check([sys.executable, "-m", "py_compile", str(py_file)], f"Python syntax: {py_file.relative_to(ROOT)}")
    for js_file in JS_FILES:
        run_check(["node", "--check", str(js_file)], f"JS syntax: {js_file.relative_to(ROOT)}")
    run_check([sys.executable, str(ROOT / "scripts" / "test_update_bayes.py")], "Bayesian TDEE segmentation tests")
    run_check([sys.executable, str(ROOT / "scripts" / "test_sync_google_sheets.py")], "Google Sheets rollover and data-loss tests")
    run_check([sys.executable, str(ROOT / "scripts" / "test_sync_steps.py")], "Apple Health source-overlap tests")
    run_check([sys.executable, str(ROOT / "scripts" / "test_sync_whoop.py")], "WHOOP token persistence retry tests")
    run_check([sys.executable, str(ROOT / "scripts" / "test_asset_versions.py")], "Local asset versioning tests")
    run_check(["node", "--test", str(ROOT / "scripts" / "test_year_rollover.cjs")], "Year rollover browser tests")
    run_check(["node", "--test", str(ROOT / "scripts" / "test_chart_annotations.cjs")], "Chart annotation layout tests")
    run_check(["node", "--test", str(ROOT / "scripts" / "test_weekly_planning.cjs")], "Weekly planning and progress-change tests")
    run_check(["node", "--test", str(ROOT / "scripts" / "test_body_composition.cjs")], "Body composition consistency tests")
    run_check(["node", "--test", str(ROOT / "scripts" / "test_growth.cjs")], "Build view, calibration and weekly adjustments")
    run_check(["node", "--test", str(ROOT / "scripts" / "test_phase_accuracy.cjs")], "Phase scoring and saved forecast accuracy")
    run_check(["node", "--test", str(ROOT / "scripts" / "test_scenario_energy.cjs")], "Scenario energy accounting tests")
    run_check(["node", "--test", str(ROOT / "scripts" / "test_weekly_review.cjs")], "Weekly review, energy balance and export tests")
    run_check(["node", "--test", str(ROOT / "scripts" / "test_sleep_alignment.cjs")], "Sleep wake-date alignment tests")
    run_check(["node", "--test", str(ROOT / "scripts" / "test_drink_parser.cjs")], "Alcohol parser fixtures")
    run_check([sys.executable, str(ROOT / "scripts" / "test_drink_parser.py")], "Python/JS alcohol parser parity")
    run_check([sys.executable, str(ROOT / "scripts" / "update_data_asset_version.py"), "--check"], "Local asset cache keys")
    validate_data_footer()
    print("\nAll dashboard validation checks passed.")


if __name__ == "__main__":
    main()
