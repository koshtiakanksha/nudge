from datetime import date, timedelta

import pytest

from app.services.runway_service import (
    CashEvent,
    RepeatingEvent,
    compute_runway,
    expand_repeating_events,
)

START = date(2027, 1, 11)
END = date(2027, 2, 7)  # 28 days, both ends included


def runway(**overrides):
    inputs = {
        "start_date": START,
        "end_date": END,
        "money_now": 500,
        "income_events": [CashEvent(date(2027, 2, 1), 400, "Paycheck")],
        "bills": [CashEvent(date(2027, 1, 25), 300, "Rent")],
        "weekly_spending": 140,
    }
    return compute_runway(**{**inputs, **overrides})


# --- compute_runway ---------------------------------------------------------


def test_runs_out_mid_semester_even_though_a_later_paycheck_recovers_it():
    # $20/day. Jan 24 ends at 220, then rent makes Jan 25 end at -100.
    # Jan 31 is the low point (-220), and Feb 1's paycheck lifts it again.
    result = runway()
    assert result.run_out_date == date(2027, 1, 25)
    assert result.surplus is None
    assert result.lowest_balance == -220.0
    assert result.lowest_balance_date == date(2027, 1, 31)
    assert result.ending_balance == 40.0
    # Tightest day is Jan 31: (500 - 300) over 21 days = 66.666.../week.
    assert result.safe_to_spend_per_week == 66.66


def test_surplus_when_money_lasts():
    result = runway(weekly_spending=35)
    assert result.run_out_date is None
    assert result.surplus == result.ending_balance == 460.0
    assert result.lowest_balance == 95.0
    assert result.lowest_balance_date == date(2027, 1, 31)


def test_ending_at_exactly_zero_is_not_running_out():
    result = runway(money_now=560, income_events=[], bills=[])
    assert result.run_out_date is None
    assert result.surplus == 0.0
    assert result.lowest_balance == 0.0
    assert result.lowest_balance_date == END


def test_same_day_income_and_bill_offset_each_other():
    day = date(2027, 1, 20)
    result = runway(
        money_now=10, weekly_spending=0, income_events=[CashEvent(day, 900)], bills=[CashEvent(day, 900)]
    )
    assert result.run_out_date is None
    assert result.lowest_balance == 10.0


def test_one_day_range_counts_one_day_of_spending():
    result = runway(end_date=START, money_now=100, weekly_spending=70, income_events=[], bills=[])
    assert result.surplus == 90.0
    assert result.safe_to_spend_per_week == 700.0


def test_no_events_and_no_spending_leaves_money_untouched():
    result = runway(income_events=[], bills=[], weekly_spending=0)
    assert result.surplus == result.lowest_balance == 500.0
    assert result.lowest_balance_date == START  # ties go to the earliest day


def test_event_order_does_not_matter():
    bills = [CashEvent(date(2027, 1, 25), 100), CashEvent(date(2027, 1, 12), 50)]
    assert runway(bills=bills) == runway(bills=bills[::-1])


def test_events_on_boundary_dates_count_and_outside_ones_do_not():
    day = timedelta(days=1)
    result = runway(
        weekly_spending=0,
        income_events=[CashEvent(START - day, 1000), CashEvent(START, 10), CashEvent(END, 20)],
        bills=[CashEvent(END, 5), CashEvent(END + day, 1000)],
    )
    assert result.ending_balance == 525.0


def test_overdraft_at_the_start_runs_out_immediately():
    result = runway(money_now=-50, weekly_spending=0)
    assert result.run_out_date == START
    assert result.safe_to_spend_per_week == 0.0


def test_safe_to_spend_is_zero_when_bills_alone_cannot_be_covered():
    assert runway(money_now=200).safe_to_spend_per_week == 0.0


def test_safe_to_spend_does_not_depend_on_current_spending():
    assert runway(weekly_spending=0).safe_to_spend_per_week == runway(weekly_spending=999).safe_to_spend_per_week


def test_spending_the_safe_amount_never_runs_out_but_a_cent_more_per_day_does():
    safe = runway().safe_to_spend_per_week
    assert runway(weekly_spending=safe).run_out_date is None
    assert runway(weekly_spending=safe + 0.07).run_out_date is not None


@pytest.mark.parametrize(
    "bad",
    [
        {"end_date": START - timedelta(days=1)},
        {"weekly_spending": -1},
        {"buffer": -1},
        {"income_events": [CashEvent(START, -5)]},
        {"bills": [CashEvent(START, -5)]},
    ],
)
def test_invalid_input_is_rejected(bad):
    with pytest.raises(ValueError):
        runway(**bad)


# --- buffer -----------------------------------------------------------------


def test_buffer_defaults_to_zero():
    assert runway() == runway(buffer=0)


def test_buffer_stays_untouched_when_spending_the_safe_amount():
    # Tightest day: (500 - 300 - 80 buffer) over 21 days = 40/week.
    safe = runway(buffer=80).safe_to_spend_per_week
    assert safe == 40.0
    assert runway(weekly_spending=safe).lowest_balance == 80.0


def test_buffer_only_changes_safe_to_spend():
    plain, buffered = runway(), runway(buffer=80)
    assert buffered.run_out_date == plain.run_out_date
    assert buffered.lowest_balance == plain.lowest_balance


def test_safe_to_spend_is_zero_when_buffer_cannot_be_kept():
    result = runway(buffer=250, weekly_spending=0)
    assert result.safe_to_spend_per_week == 0.0
    assert result.run_out_date is None


# --- expand_repeating_events ------------------------------------------------


def dates(event, start, end):
    return [e.date for e in expand_repeating_events([event], start, end)]


def test_stipend_on_the_first_includes_both_boundary_dates():
    stipend = RepeatingEvent(1200, "monthly", day_of_month=1, name="Stipend")
    assert expand_repeating_events([stipend], date(2027, 1, 1), date(2027, 3, 1)) == [
        CashEvent(date(2027, 1, 1), 1200, "Stipend"),
        CashEvent(date(2027, 2, 1), 1200, "Stipend"),
        CashEvent(date(2027, 3, 1), 1200, "Stipend"),
    ]


def test_rent_on_the_first_skips_a_first_that_already_passed():
    rent = RepeatingEvent(700, "monthly", day_of_month=1, name="Rent")
    assert dates(rent, date(2026, 11, 15), date(2027, 1, 31)) == [date(2026, 12, 1), date(2027, 1, 1)]


def test_biweekly_paycheck_keeps_its_rhythm_from_a_past_payday():
    paycheck = RepeatingEvent(400, "biweekly", first_date=date(2027, 1, 1))
    assert dates(paycheck, START, date(2027, 2, 12)) == [
        date(2027, 1, 15),
        date(2027, 1, 29),
        date(2027, 2, 12),
    ]


def test_weekly_event_does_not_happen_before_its_first_date():
    shift = RepeatingEvent(90, "weekly", first_date=date(2027, 1, 22))
    assert dates(shift, START, END) == [date(2027, 1, 22), date(2027, 1, 29), date(2027, 2, 5)]


def test_monthly_respects_an_optional_first_date():
    rent = RepeatingEvent(700, "monthly", day_of_month=1, first_date=date(2027, 2, 15))
    assert dates(rent, date(2027, 1, 1), date(2027, 4, 1)) == [date(2027, 3, 1), date(2027, 4, 1)]


def test_monthly_on_the_31st_uses_the_last_day_of_short_months():
    bill = RepeatingEvent(50, "monthly", day_of_month=31)
    assert dates(bill, date(2028, 1, 1), date(2028, 4, 30)) == [
        date(2028, 1, 31),
        date(2028, 2, 29),
        date(2028, 3, 31),
        date(2028, 4, 30),
    ]


def test_several_repeating_events_come_back_in_date_order():
    events = [
        RepeatingEvent(400, "biweekly", first_date=date(2027, 1, 15)),
        RepeatingEvent(1200, "monthly", day_of_month=1),
    ]
    result = expand_repeating_events(events, START, END)
    assert [e.date for e in result] == [date(2027, 1, 15), date(2027, 1, 29), date(2027, 2, 1)]


@pytest.mark.parametrize(
    "event",
    [
        RepeatingEvent(10, "yearly", first_date=START),
        RepeatingEvent(10, "weekly"),
        RepeatingEvent(10, "biweekly"),
        RepeatingEvent(10, "monthly"),
        RepeatingEvent(10, "monthly", day_of_month=0),
        RepeatingEvent(10, "monthly", day_of_month=32),
        RepeatingEvent(10, "weekly", first_date=START, day_of_month=1),
        RepeatingEvent(-10, "weekly", first_date=START),
    ],
)
def test_invalid_repeating_event_is_rejected(event):
    with pytest.raises(ValueError):
        expand_repeating_events([event], START, END)


def test_expanding_a_backwards_range_is_rejected():
    with pytest.raises(ValueError):
        expand_repeating_events([], END, START)


def test_semester_with_stipend_paycheck_and_rent():
    start, end = date(2027, 1, 11), date(2027, 3, 14)  # 9 weeks
    income = expand_repeating_events(
        [
            RepeatingEvent(600, "monthly", day_of_month=1, name="Stipend"),
            RepeatingEvent(200, "biweekly", first_date=date(2027, 1, 15), name="Paycheck"),
        ],
        start,
        end,
    )
    rent = expand_repeating_events([RepeatingEvent(700, "monthly", day_of_month=1, name="Rent")], start, end)
    result = compute_runway(
        start_date=start, end_date=end, money_now=300, income_events=income, bills=rent, weekly_spending=70
    )
    # 300 + 2 stipends (1200) + 5 paychecks (1000) - 2 rents (1400) - 9 * 70
    assert result.surplus == 470.0
    assert result.run_out_date is None
    # Low point is the day before the first paycheck: 300 - 4 * 10.
    assert result.lowest_balance == 260.0
    assert result.lowest_balance_date == date(2027, 1, 14)
