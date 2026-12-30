"""Offline regression tests for the portfolio's end-of-day quote job."""

import io
import json
import unittest
from contextlib import ExitStack, redirect_stdout
from copy import deepcopy
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from scripts import daily_close as job


TODAY = "2025-03-10"  # Monday after the US daylight saving transition.
FRIDAY = "2025-03-07"
MARKET = {"clndr_dt": TODAY, "isBusinessDay": True, "prevTrdDTRaw": FRIDAY}
PRICES = {"A": [[FRIDAY, 1250]], "B": [[FRIDAY, 0.5001]]}
ROWS = [
    {"symbol": "A", "lastsale": "$1,200.25", "netchange": "-49.75"},
    {"symbol": "B", "lastsale": "$0.5101", "netchange": "+0.0100"},
]


def eastern(hour, minute=0):
    return datetime(2025, 3, 10, hour, minute, tzinfo=job.NY)


def response(*quotes):
    data = [{"t": day, "c": price} for day, price in quotes]
    return io.BytesIO(json.dumps({"data": data}).encode())


class MarketCalendarTests(unittest.TestCase):
    def test_use_previous_close_before_open_and_on_holidays(self):
        self.assertEqual(job.closing_day(MARKET, eastern(9, 29)), FRIDAY)
        holiday = dict(MARKET, isBusinessDay=False)
        self.assertEqual(job.closing_day(holiday, eastern(19)), FRIDAY)

    def test_only_accept_finalized_closes(self):
        for now in (eastern(9, 30), eastern(16, 59)):
            with self.assertRaisesRegex(ValueError, "finalized"):
                job.closing_day(MARKET, now)
        self.assertEqual(job.closing_day(MARKET, eastern(17)), TODAY)

    def test_reject_cached_calendar(self):
        with self.assertRaisesRegex(ValueError, "Stale"):
            job.closing_day(dict(MARKET, clndr_dt=FRIDAY), eastern(19))


class NasdaqTests(unittest.TestCase):
    def test_signed_changes_penny_stocks_and_repeated_runs(self):
        prices = deepcopy(PRICES)
        self.assertTrue(job.update(prices, ROWS, TODAY))
        self.assertFalse(job.update(prices, ROWS, TODAY))
        self.assertEqual(prices["A"], [[FRIDAY, 1250], [TODAY, 1200.25]])
        self.assertEqual(prices["B"], [[FRIDAY, 0.5001], [TODAY, 0.5101]])

    def test_invalid_second_quote_leaves_entire_batch_untouched(self):
        for rows in (
            ROWS[:1],
            ROWS + [ROWS[1]],
            [ROWS[0], dict(ROWS[1], netchange="-0.5000")],
            [ROWS[0], dict(ROWS[1], lastsale="$0")],
            [ROWS[0], dict(ROWS[1], lastsale="NaN")],
            [ROWS[0], dict(ROWS[1], netchange="Infinity")],
        ):
            with self.subTest(rows=rows):
                prices = deepcopy(PRICES)
                with self.assertRaises((ValueError, KeyError)):
                    job.update(prices, rows, TODAY)
                self.assertEqual(prices, PRICES)

    def test_reject_conflicting_or_older_session(self):
        prices = deepcopy(PRICES)
        for day in ("2025-03-06", FRIDAY):
            with self.assertRaises(ValueError):
                job.update(prices, ROWS, day)
            self.assertEqual(prices, PRICES)


class BackfillTests(unittest.TestCase):
    def setUp(self):
        self.prices = deepcopy(PRICES)
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.object(job, "sleep"))
        stack.enter_context(redirect_stdout(io.StringIO()))
        self.download = stack.enter_context(patch.object(job, "urlopen"))
        self.full_refresh = stack.enter_context(patch.object(job, "refresh_history"))
        self.nasdaq = stack.enter_context(patch.object(job, "nasdaq", return_value=MARKET))
        self.clock = stack.enter_context(patch.object(job, "datetime", wraps=datetime))
        self.clock.now.return_value = eastern(17)
        self.path = Path(stack.enter_context(TemporaryDirectory())) / "prices.json"
        self.path.write_text(json.dumps(self.prices))
        stack.enter_context(patch.object(job, "DEST", self.path))

    def test_newest_first_responses_skip_partial_and_future_sessions(self):
        self.download.side_effect = [
            response(("2025-03-12", 9), ("2025-03-11", 8), (TODAY, 1200), (FRIDAY, 1250)),
            response((FRIDAY, 0.5), (TODAY, 0.51)),
        ]
        now = datetime(2025, 3, 11, 16, 59, tzinfo=job.NY)
        self.assertTrue(job.recent_history(self.prices, now))
        self.assertEqual(self.prices["A"], [[FRIDAY, 1250], [TODAY, 1200]])
        self.assertEqual(self.prices["B"], [[FRIDAY, 0.5001], [TODAY, 0.51]])

    def test_reject_different_calendar_bad_overlap_or_invalid_price(self):
        for bad_rows in (
            [(FRIDAY, 0.5)],
            [(TODAY, 0.51)],
            [(FRIDAY, 5), (TODAY, 0.51)],
            [(FRIDAY, 0.5), (TODAY, 0.51), (TODAY, 0.52)],
            [(FRIDAY, 0.5), (TODAY, "inf")],
            [(FRIDAY, 0.5), (TODAY, -1)],
        ):
            with self.subTest(rows=bad_rows):
                self.download.side_effect = [
                    response((FRIDAY, 1250), (TODAY, 1200)),
                    response(*bad_rows),
                ]
                with self.assertRaises(ValueError):
                    job.recent_history(self.prices, eastern(17))
                self.assertEqual(self.prices, PRICES)

    def test_before_open_missed_close_uses_dated_history(self):
        self.clock.now.return_value = eastern(9)
        self.path.write_text(json.dumps({"A": [["2025-03-05", 1250]]}))
        self.download.return_value = response(
            (FRIDAY, 1200), ("2025-03-06", 1250), ("2025-03-05", 1250)
        )
        job.main()
        self.nasdaq.assert_called_once_with("market-info")
        self.full_refresh.assert_not_called()
        self.assertEqual(json.loads(self.path.read_text())["A"], [
            ["2025-03-05", 1250], ["2025-03-06", 1250], [FRIDAY, 1200]
        ])
        self.assertFalse(self.path.with_suffix(".tmp").exists())

    def test_failed_sources_do_not_save_unverified_prices(self):
        self.nasdaq.side_effect = [MARKET, {"rows": ROWS[:1]}]
        self.download.side_effect = [response((FRIDAY, 1250), (TODAY, 1200)), OSError()]
        self.full_refresh.side_effect = SystemExit(1)
        original = self.path.read_bytes()
        with self.assertRaises(SystemExit):
            job.main()
        self.full_refresh.assert_called_once_with([])
        self.assertEqual(self.path.read_bytes(), original)
