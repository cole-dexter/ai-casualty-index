"""Append one verified closing session to the portfolio's existing snapshot."""

import json
from datetime import datetime
from decimal import Decimal
from urllib.request import Request, urlopen

from refresh_prices import DEST, NY, USER_AGENT, main as refresh_history


def nasdaq(endpoint):
    request = Request("https://api.nasdaq.com/api/" + endpoint,
                      headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urlopen(request, timeout=30) as response:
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
    quotes = {row["symbol"]: row for row in rows}
    changed = False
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
        history.append([day, float(close)])
        changed = True
    return changed


def main():
    now = datetime.now(NY)
    market = nasdaq("market-info")
    day = closing_day(market, now)
    prices = json.loads(DEST.read_text())
    rows = nasdaq("screener/stocks?tableonly=true&limit=10000&download=true")["rows"]
    print(f"Checking {len(prices)} Nasdaq closes for {day}")
    if now.hour >= 17 and market["isBusinessDay"]:
        previous_day = market["prevTrdDTRaw"][:10]
        if any(series[-1][0] not in (day, previous_day) for series in prices.values()):
            print("Missing trading sessions. Refreshing complete histories.")
            refresh_history([])
            return
    try:
        changed = update(prices, rows, day)
    except (KeyError, ValueError, ArithmeticError) as error:
        print(f"{error}. Refreshing complete histories.")
        refresh_history([])
        return
    if changed:
        tmp = DEST.with_suffix(".tmp")
        tmp.write_text(json.dumps(prices, separators=(",", ":"), allow_nan=False) + "\n")
        tmp.replace(DEST)


if __name__ == "__main__":
    main()
