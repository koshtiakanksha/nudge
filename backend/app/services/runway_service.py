"""
Runway service: "Will my money last the semester?"

Pure functions only: no database, API, LLM, or clock access. The caller
passes start_date (normally today), so the same inputs always produce
the same answer.

Amounts are handled as exact fractions internally, because a weekly
amount split over 7 days rarely lands on a whole cent. Results are
floats rounded to the cent, like the other services.
"""
from __future__ import annotations

import calendar
import math
from collections import defaultdict
from dataclasses import dataclass
from datetime import date as date_type
from datetime import timedelta
from fractions import Fraction

DAYS_PER_WEEK = 7
INTERVAL_DAYS = {"weekly": 7, "biweekly": 14}


@dataclass(frozen=True)
class CashEvent:
    """One dated income or bill. Amounts are positive for both."""

    date: date_type
    amount: float
    name: str = ""


@dataclass(frozen=True)
class RepeatingEvent:
    """
    An income or bill that repeats.

    "weekly" / "biweekly": repeats from first_date, which may be in the
    past (e.g. the most recent payday).
    "monthly": falls on day_of_month, or on the last day of months that
    are too short. first_date is optional here.

    Nothing is ever generated before first_date.
    """

    amount: float
    frequency: str  # "weekly" | "biweekly" | "monthly"
    first_date: date_type | None = None
    day_of_month: int | None = None
    name: str = ""


@dataclass(frozen=True)
class RunwayResult:
    run_out_date: date_type | None  # first day that ends below $0
    surplus: float | None  # money left on end_date; None if it ever runs out
    ending_balance: float
    lowest_balance: float
    lowest_balance_date: date_type  # earliest day, if tied
    safe_to_spend_per_week: float


def _exact(value: float, label: str, *, allow_negative: bool = False) -> Fraction:
    amount = Fraction(str(value))  # via str so 0.1 means 0.1; rejects nan/inf
    if amount < 0 and not allow_negative:
        raise ValueError(f"{label} cannot be negative")
    return amount


def _check_range(start_date: date_type, end_date: date_type) -> None:
    if end_date < start_date:
        raise ValueError("end_date cannot be before start_date")


def _monthly_dates(day_of_month: int, start: date_type, end: date_type) -> list[date_type]:
    dates = []
    year, month = start.year, start.month
    while (year, month) <= (end.year, end.month):
        last_day = calendar.monthrange(year, month)[1]
        day = date_type(year, month, min(day_of_month, last_day))
        if start <= day <= end:
            dates.append(day)
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)
    return dates


def _interval_dates(first: date_type, interval: int, start: date_type, end: date_type) -> list[date_type]:
    # Jump straight to the first occurrence on or after start.
    intervals_to_skip = max(math.ceil((start - first).days / interval), 0)
    day = first + timedelta(days=intervals_to_skip * interval)
    dates = []
    while day <= end:
        dates.append(day)
        day += timedelta(days=interval)
    return dates


def _occurrences(event: RepeatingEvent, start: date_type, end: date_type) -> list[date_type]:
    if event.frequency == "monthly":
        if event.day_of_month is None or not 1 <= event.day_of_month <= 31:
            raise ValueError("monthly events need a day_of_month from 1 to 31")
        return _monthly_dates(event.day_of_month, max(start, event.first_date or start), end)

    if event.frequency in INTERVAL_DAYS:
        if event.first_date is None:
            raise ValueError(f"{event.frequency} events need a first_date")
        if event.day_of_month is not None:
            raise ValueError("day_of_month only applies to monthly events")
        return _interval_dates(event.first_date, INTERVAL_DAYS[event.frequency], start, end)

    raise ValueError(f"unknown frequency: {event.frequency!r}")


def expand_repeating_events(
    events: list[RepeatingEvent], start_date: date_type, end_date: date_type
) -> list[CashEvent]:
    """Turn repeating events into dated ones, in date order, with both ends included."""
    _check_range(start_date, end_date)
    expanded = []
    for event in events:
        _exact(event.amount, "event amount")
        expanded += [CashEvent(day, event.amount, event.name) for day in _occurrences(event, start_date, end_date)]
    return sorted(expanded, key=lambda e: e.date)


def compute_runway(
    *,
    start_date: date_type,
    end_date: date_type,
    money_now: float,
    income_events: list[CashEvent],
    bills: list[CashEvent],
    weekly_spending: float,
    buffer: float = 0,
) -> RunwayResult:
    """
    Walk the balance day by day from start_date through end_date.

    - Weekly spending is spread evenly, and both end dates are spending days.
    - Balances are end-of-day, so same-day income and bills offset.
    - Events on start_date are treated as not yet part of money_now;
      events outside the range are ignored.
    - safe_to_spend_per_week is the most that could be spent each week
      (instead of weekly_spending) with every day ending at or above
      buffer. It is 0 if that's impossible. buffer affects nothing else.
    """
    _check_range(start_date, end_date)
    daily_spending = _exact(weekly_spending, "weekly_spending") / DAYS_PER_WEEK
    reserve = _exact(buffer, "buffer")

    net_by_day: dict[date_type, Fraction] = defaultdict(Fraction)
    for event in income_events:
        net_by_day[event.date] += _exact(event.amount, "income amount")
    for bill in bills:
        net_by_day[bill.date] -= _exact(bill.amount, "bill amount")

    before_spending = _exact(money_now, "money_now", allow_negative=True)
    balances: list[tuple[date_type, Fraction]] = []
    weekly_limits: list[Fraction] = []
    for days_elapsed in range(1, (end_date - start_date).days + 2):
        day = start_date + timedelta(days=days_elapsed - 1)
        before_spending += net_by_day.get(day, 0)
        balances.append((day, round(before_spending - daily_spending * days_elapsed, 2)))
        weekly_limits.append((before_spending - reserve) * DAYS_PER_WEEK / days_elapsed)

    run_out_date = next((day for day, balance in balances if balance < 0), None)
    lowest_date, lowest = min(balances, key=lambda item: item[1])
    ending = float(balances[-1][1])
    # Round down: rounding up could suggest an amount that doesn't fit.
    safe_per_week = math.floor(max(min(weekly_limits), 0) * 100) / 100

    return RunwayResult(
        run_out_date=run_out_date,
        surplus=ending if run_out_date is None else None,
        ending_balance=ending,
        lowest_balance=float(lowest),
        lowest_balance_date=lowest_date,
        safe_to_spend_per_week=safe_per_week,
    )
