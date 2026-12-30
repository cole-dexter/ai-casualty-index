"""Append one verified closing session to the portfolio's existing snapshot."""

import json
from datetime import datetime
from decimal import Decimal
from math import isfinite
from time import sleep
from urllib.request import Request, urlopen

if __package__:
    from .refresh_prices import DEST, NY, USER_AGENT, main as refresh_history
else:
    from refresh_prices import DEST, NY, USER_AGENT, main as refresh_history


def nasdaq(endpoint):
    request = Request("https://api.nasdaq.com/api/" + endpoint,
                      headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urlopen(request, timeout=12) as response:
        return json.load(response)["data"]


def closing_day(market, now):
    if market["clndr_dt"][:10] != now.date().isoformat():
        raise ValueError("Stale Nasdaq calendar")
    if market["isBusinessDay"] and now.hour >= 17:
        return now.date().isoformat()
    if market["isBusinessDay"] and (now.hour, now.minute) >= (9, 30):
        raise ValueError("Wait for finalized closes at 5 pm Eastern")
    return market["prevTrdDTRaw"][:10]


def update(prices, rows, day):
    # Check the entire batch before writing. The screen's implied prior close
    # detects missed trading days, split discontinuities and stale responses.
    quotes = {}
    for row in rows:
        symbol = row["symbol"]
        if symbol in prices:
            if symbol in quotes:
                raise ValueError(f"Duplicate quote for {symbol}")
            quotes[symbol] = row
    additions = {}
    for symbol, history in prices.items():
        quote = quotes[symbol]
        close = Decimal(quote["lastsale"].removeprefix("$").replace(",", ""))
        prior = close - Decimal(quote["netchange"])
        last = history[-1][0]
        if not close.is_finite() or not prior.is_finite() or close <= 0 or last > day:
            raise ValueError(f"Invalid {symbol} close or session")
        if last == day:
            if abs(Decimal(str(history[-1][1])) - close) > Decimal("0.005"):
                raise ValueError(f"Conflicting {symbol} close for {day}")
            continue
        if abs(Decimal(str(history[-1][1])) - prior) > Decimal("0.005"):
            raise ValueError(f"{symbol} has a price discontinuity after {last}")
        additions[symbol] = [day, float(close)]
    for symbol, row in additions.items():
        prices[symbol].append(row)
    return bool(additions)


def recent_history(prices, now):
    """Backfill delayed sessions with dated, dividend-unadjusted closes."""
    sessions = None
    additions = {}
    for symbol, series in prices.items():
        request = Request(f"https://stockanalysis.com/api/symbol/s/{symbol}/history?range=1M",
                          headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        with urlopen(request, timeout=20) as response:
            rows = json.load(response)["data"]
        latest = series[-1][0]
        history = {}
        for row in rows:
            trading_day = datetime.strptime(row["t"], "%Y-%m-%d").date()
            price = float(row["c"])
            if not isfinite(price) or price <= 0:
                raise ValueError(f"Invalid quote for {symbol}")
            if trading_day < now.date() or (trading_day == now.date() and now.hour >= 17):
                day = trading_day.isoformat()
                if day in history:
                    raise ValueError(f"Duplicate quote for {symbol} on {day}")
                history[day] = price
        # Refuse to join two differently split-adjusted price series.
        if latest not in history or abs(history[latest] - series[-1][1]) > 0.0051:
            raise ValueError(f"Cannot match {symbol} history on {latest}")
        dates = sorted(d for d in history if d > latest)
        if sessions is not None and dates != sessions:
            raise ValueError(f"Inconsistent trading calendar for {symbol}")
        sessions = dates
        additions[symbol] = [[d, history[d]] for d in dates]
        sleep(0.4)
    for symbol, rows in additions.items():
        prices[symbol].extend(rows)
    print(f"Verified Stock Analysis history for {len(prices)} companies. New sessions: {sessions}")
    return bool(sessions)


def main():
    now = datetime.now(NY)
    prices = json.loads(DEST.read_text())
    try:
        market = nasdaq("market-info")
        day = closing_day(market, now)
        if all(series[-1][0] == day for series in prices.values()):
            return
        # Nasdaq only identifies the previous session for today's close. An
        # older gap needs dated quotes even if two prior prices happen to match.
        previous_day = market["prevTrdDTRaw"][:10]
        if day == previous_day or any(series[-1][0] not in (day, previous_day)
                                     for series in prices.values()):
            raise ValueError("Missing trading sessions")
        rows = nasdaq("screener/stocks?tableonly=true&limit=10000&download=true")["rows"]
        print(f"Checking {len(prices)} Nasdaq closes for {day}")
        changed = update(prices, rows, day)
    except (OSError, KeyError, ValueError, ArithmeticError, TypeError) as error:
        print(f"Nasdaq: {error}. Checking recent history.")
        try:
            changed = recent_history(prices, now)
        except (OSError, KeyError, ValueError, TypeError) as history_error:
            print(f"Stock Analysis: {history_error}. Refreshing complete histories.")
            refresh_history([])
            return
    if changed:
        tmp = DEST.with_suffix(".tmp")
        tmp.write_text(json.dumps(prices, separators=(",", ":"), allow_nan=False) + "\n")
        tmp.replace(DEST)


if __name__ == "__main__":
    main()
