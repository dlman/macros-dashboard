#!/usr/bin/env python3

import json
import tempfile
import unittest
from collections import OrderedDict
from datetime import datetime
from pathlib import Path

from sync_google_sheets import (apply_csv_to_bucket, last_completed_macro_date, monthly_csv_urls,
                                parse_existing_macro_data, render_data_js)


HEADERS = ["Date", "Protein", "Carbs", "Fat", "Calories", "Weight", "Lifting", "Drinks", "Notes"]


def csv_row(date: str, protein: str = "160") -> list[str]:
    return [date, protein, "150", "70", "1900", "155.0", "", "", ""]


def stored_row(date: str) -> OrderedDict:
    return OrderedDict([
        ("date", date), ("protein", 160), ("carbs", 150), ("fat", 70),
        ("calories", 1900), ("weight", 155.0), ("lifting", None),
        ("drinks", None), ("notes", None),
    ])


class GoogleSheetsSyncSafetyTests(unittest.TestCase):
    def test_cutoff_is_the_day_before_the_sync_in_pacific_time(self):
        for timestamp, expected in [
            ("2026-12-22T17:34:52+00:00", "2026-12-21"),
            ("2026-12-23T07:59:59+00:00", "2026-12-21"),
            ("2026-12-23T08:00:00+00:00", "2026-12-22"),
            ("2026-07-01T07:00:00+00:00", "2026-06-30"),
            ("2027-01-01T12:00:00+00:00", "2026-12-31"),
        ]:
            with self.subTest(timestamp=timestamp):
                self.assertEqual(last_completed_macro_date(datetime.fromisoformat(timestamp)), expected)

    def test_optional_csv_links_add_new_year_without_changing_defaults(self):
        url = "https://docs.google.com/spreadsheets/d/e/EXAMPLE/pub?gid=123&output=csv"
        self.assertEqual(monthly_csv_urls(json.dumps({"2027-01": url}))["2027-01"], url)
        self.assertNotIn("2027-01", monthly_csv_urls(""))
        for value in ["[]", "invalid", '{"2027-01":null}', json.dumps({"2027-13": url}),
                      json.dumps({"2026-12": url}), json.dumps({"2027-01": url.replace("docs.google.com", "example.org")})]:
            with self.subTest(value=value), self.assertRaises(SystemExit):
                monthly_csv_urls(value)

    def test_new_tab_can_wait_for_data_but_existing_month_cannot_be_emptied(self):
        buckets = OrderedDict()
        self.assertEqual(apply_csv_to_bucket(buckets, [HEADERS], "2027-01"), [])
        self.assertNotIn("2027-01", buckets)
        apply_csv_to_bucket(buckets, [HEADERS, csv_row("2027-01-01")], "2027-01")
        with self.assertRaisesRegex(SystemExit, "no completed"):
            apply_csv_to_bucket(buckets, [HEADERS], "2027-01")

    def test_year_month_buckets_do_not_collide_across_years(self):
        source = """(() => {
const data = {
  \"2026-12\": [{date:\"2026-12-31\",protein:160,carbs:150,fat:70,calories:1900,weight:155,lifting:null,drinks:null,notes:null}],
  \"2027-01\": [{date:\"2027-01-01\",protein:161,carbs:151,fat:71,calories:1910,weight:154.8,lifting:null,drinks:null,notes:null}]
};
})();
"""
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "data.js"
            path.write_text(source, encoding="utf-8")
            buckets = parse_existing_macro_data(path)
        self.assertEqual(list(buckets), ["2026-12", "2027-01"])
        self.assertEqual(buckets["2026-12"][0]["date"], "2026-12-31")
        self.assertEqual(buckets["2027-01"][0]["date"], "2027-01-01")

    def test_missing_existing_date_is_rejected_without_override(self):
        buckets = OrderedDict({"2026-11": [stored_row("2026-11-01"), stored_row("2026-11-02")]})
        with self.assertRaisesRegex(SystemExit, "would remove 1 existing date"):
            apply_csv_to_bucket(buckets, [HEADERS, csv_row("2026-11-02")], "2026-11")

    def test_intentional_shrink_requires_explicit_override(self):
        buckets = OrderedDict({"2026-11": [stored_row("2026-11-01"), stored_row("2026-11-02")]})
        apply_csv_to_bucket(
            buckets,
            [HEADERS, csv_row("2026-11-02")],
            "2026-11",
            allow_shrink=True,
        )
        self.assertEqual([row["date"] for row in buckets["2026-11"]], ["2026-11-02"])

    def test_out_of_month_and_duplicate_dates_are_rejected(self):
        with self.assertRaisesRegex(SystemExit, "out-of-month date"):
            apply_csv_to_bucket(OrderedDict(), [HEADERS, csv_row("2026-12-01")], "2026-11")
        with self.assertRaisesRegex(SystemExit, "duplicate dates"):
            apply_csv_to_bucket(
                OrderedDict(),
                [HEADERS, csv_row("2026-11-01"), csv_row("2026-11-01")],
                "2026-11",
            )

    def test_rendered_bucket_keys_are_quoted_year_month_values(self):
        output = render_data_js(
            OrderedDict({"2027-01": [stored_row("2027-01-01")]}),
            [], [], [], [], "",
        )
        self.assertIn('"2027-01": [', output)


if __name__ == "__main__":
    unittest.main()
