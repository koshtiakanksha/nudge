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


# Card numbers specifically: 13-19 digits, optionally in groups separated
# by spaces or dashes (e.g. "4111 1111 1111 1111"). Masked to last four.
_CARD_NUMBER = re.compile(r"\b(?:\d[ -]?){13,19}\b")


def _mask_card(match: re.Match) -> str:
    digits = re.sub(r"\D", "", match.group(0))
    return _MASK_CHAR * 3 + digits[-4:]


def redact_for_ai(text: str | None) -> str | None:
    """Redact sensitive identifiers before sending text to an AI provider.

    Removes grouped card numbers and long account-number digit runs,
    keeping only the last four digits so a transaction is still
    recognizable. This is the boundary guarantee the privacy page
    describes.

    Note: this covers numeric identifiers, which are detectable reliably.
    It does not attempt to strip names or addresses from free text — that
    needs NER and isn't reliable enough to promise. The data Nudge sends
    (merchant names, categories, amounts) doesn't normally contain those.
    """
    if not text:
        return text
    text = _CARD_NUMBER.sub(_mask_card, text)
    return _LONG_DIGIT_RUN.sub(_mask_match, text)
