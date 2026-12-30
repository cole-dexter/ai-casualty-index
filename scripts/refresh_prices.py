"""Refresh split-adjusted daily US dollar closes from Yahoo Finance.

Run from the project directory with Python 3.10 or newer. Omit arguments to
refresh the existing index or pass one or more symbols to refresh individually.
"""
import json
import sys
import time
from datetime import datetime, timedelta, timezone
from math import isfinite
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

DEST = Path(__file__).resolve().parent.parent / "public" / "prices.json"
NY = ZoneInfo("America/New_York")
START = datetime(2021, 1, 1, tzinfo=timezone.utc)
USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"


def history(symbol):
    ticker = symbol.replace(".", "-")
    now = datetime.now(NY)
    params = urlencode({
        "period1": int(START.timestamp()),
        "period2": int(now.timestamp()),
        "interval": "1d",
        "events": "splits",
    })
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{quote(ticker)}?{params}"
    with urlopen(Request(url, headers={"User-Agent": USER_AGENT}), timeout=30) as r:
        prices = json.load(r)["chart"]["result"][0]
    meta = prices["meta"]
    if meta["currency"] != "USD" or meta["symbol"] != ticker or meta["dataGranularity"] != "1d":
        raise ValueError("Unexpected instrument, currency or interval")
    # 'close' is already adjusted for splits. 'adjclose' also includes dividends.
    closes = prices["indicators"]["quote"][0]["close"]
    rows = {}
    for ts, close in zip(prices["timestamp"], closes, strict=True):
        day = datetime.fromtimestamp(ts, NY).date()
        if day > now.date() or (day == now.date() and now.hour < 17):
            continue  # The current session may contain a partial quote.
        if close is None or not isfinite(close) or close <= 0:
            continue
        price = round(close, 4 if close < 1 else 2)
        if price > 0:
            rows[day.isoformat()] = price
    splits = prices.get("events", {}).get("splits", {})
    for split in splits.values():
        day = datetime.fromtimestamp(split["date"], NY).date()
        print(symbol, "split", day, split["splitRatio"])
    return sorted(rows.items())


def main(symbols):
    data = json.loads(DEST.read_text()) if DEST.exists() else {}
    if symbols == ["--if-due"]:
        now = datetime.now(NY)
        day = now.date() - timedelta(days=int(now.hour < 17))
        while day.weekday() > 4:
            day -= timedelta(days=1)
        stamp = DEST.parent.parent / ".refresh-date"
        if stamp.exists() and stamp.read_text() == day.isoformat():
            return
        symbols = [s for s in data if data[s][-1][0] < day.isoformat()]
        if not symbols:
            return
        # One attempt per weekday, including exchange holidays.
        stamp.write_text(day.isoformat())
    symbols = symbols or list(data)
    if not symbols:
        sys.exit("Pass one or more ticker symbols for the initial download.")
    failures = []
    for index, symbol in enumerate(symbols):
        try:
            rows = history(symbol)
            previous_dates = set(dict(data.get(symbol, [])))
            if not rows or previous_dates.difference(dict(rows)):
                raise ValueError("Stale or missing quotes")
            print(symbol, len(rows), rows[0], rows[-1], flush=True)
            data[symbol] = rows
        except (OSError, ValueError, KeyError, TypeError, IndexError) as error:
            print(symbol, error, file=sys.stderr)
            if isinstance(error, HTTPError) and error.code == 429:
                failures.extend(symbols[index:])
                break  # Respect rate limits and leave unrequested symbols alone.
            failures.append(symbol)
        time.sleep(0.3)
    if data:
        DEST.parent.mkdir(exist_ok=True)
        temp = DEST.with_suffix(".tmp")
        temp.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n")
        temp.replace(DEST)
    if failures:
        sys.exit("Kept prior quotes where available for " + ", ".join(failures))


if __name__ == "__main__":
    main([arg if arg == "--if-due" else arg.upper() for arg in sys.argv[1:]])
