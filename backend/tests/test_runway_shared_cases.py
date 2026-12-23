"""The browser has its own copy of the runway maths (frontend/lib/runway.ts).

Both copies run the cases in shared/runway-cases.json so they can't drift apart.
"""
import json
from dataclasses import asdict
from datetime import date
from pathlib import Path

import pytest

from app.services.runway_service import CashEvent, RepeatingEvent, compute_runway, expand_repeating_events

CASES = json.loads((Path(__file__).resolve().parents[2] / "shared" / "runway-cases.json").read_text())


def cash(event):
    return CashEvent(date.fromisoformat(event["date"]), event["amount"])


def repeating(event):
    first = event.get("first_date")
    return RepeatingEvent(
        event["amount"], event["frequency"], date.fromisoformat(first) if first else None, event.get("day_of_month")
    )


@pytest.mark.parametrize("case", CASES["runway"], ids=lambda c: c["name"])
def test_runway_case(case):
    data = case["input"]
    start, end = date.fromisoformat(data["start_date"]), date.fromisoformat(data["end_date"])

    def events(kind):
        repeats = [repeating(e) for e in data[f"repeating_{kind}"]]
        return [cash(e) for e in data[kind]] + expand_repeating_events(repeats, start, end)

    result = asdict(
        compute_runway(
            start_date=start,
            end_date=end,
            money_now=data["money_now"],
            income_events=events("income"),
            bills=events("bills"),
            weekly_spending=data["weekly_spending"],
            buffer=data["buffer"],
        )
    )
    actual = {k: v.isoformat() if isinstance(v, date) else v for k, v in result.items()}
    assert actual == case["expected"]


@pytest.mark.parametrize("case", CASES["expand"], ids=lambda c: c["name"])
def test_expand_case(case):
    start, end = date.fromisoformat(case["start_date"]), date.fromisoformat(case["end_date"])
    expanded = expand_repeating_events([repeating(case["event"])], start, end)
    assert [e.date.isoformat() for e in expanded] == case["dates"]
