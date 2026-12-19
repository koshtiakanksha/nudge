"""Privacy helpers for reducing the sensitivity of stored/logged data.

mask_account_numbers collapses long digit runs (account and card numbers
that leak into statement descriptions) down to their last four digits, so
what we persist and categorize keeps enough to recognize a transaction
without storing a full account number.
"""
import re

# A run of 7+ digits is almost always an account/card number, not a price
# or date. Shorter runs (amounts, years, small ids) are left alone.
_LONG_DIGIT_RUN = re.compile(r"\d{7,}")
_MASK_CHAR = "\u2022"  # bullet


def _mask_match(match: re.Match) -> str:
    digits = match.group(0)
    return _MASK_CHAR * 3 + digits[-4:]


def mask_account_numbers(text: str | None) -> str | None:
    """Mask long digit runs, keeping the last four digits.

    "TRANSFER TO 123456789" -> "TRANSFER TO \u2022\u2022\u20226789".
    Returns the input unchanged when there is nothing to mask, and passes
    through None/empty for convenience at call sites.
    """
    if not text:
        return text
    return _LONG_DIGIT_RUN.sub(_mask_match, text)
