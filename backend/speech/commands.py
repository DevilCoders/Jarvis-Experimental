"""Build a local speech vocabulary without changing typed command matching."""

import json
from collections.abc import Callable

from ..providers.rule_based import normalize

SMALL = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
]
TENS = [
    "zero",
    "ten",
    "twenty",
    "thirty",
    "forty",
    "fifty",
    "sixty",
    "seventy",
    "eighty",
    "ninety",
]
INITIALS = {"cpu", "gpu", "usb", "ssd", "api", "vpn", "ip", "pc", "url"}


def pronounce(word: str) -> str:
    if word in INITIALS:
        return " ".join(word)
    if not word.isascii() or not word.isdigit():
        return word
    if len(word) > 2 or word.startswith("0"):
        return " ".join(SMALL[int(d)] for d in word)
    n = int(word)
    if n < 20:
        return SMALL[n]
    return TENS[n // 10] + (" " + SMALL[n % 10] if n % 10 else "")


def vocabulary(
    phrases: list[str], language: str, lookup: Callable[[str], int]
) -> tuple[str, dict[str, str]]:
    """Keep the original address prefix and prefer explicit phrases over aliases."""
    known = {normalize(p) for p in phrases}
    known.update({"jarvis " + p for p in known if "jarvis" not in p.split()})
    commands = {p: p for p in known}
    if language.split("-")[0].lower() == "en":
        aliases: dict[str, set[str]] = {}
        for phrase in known:
            spoken = " ".join(pronounce(w) for w in phrase.split())
            if spoken not in known:
                aliases.setdefault(spoken, set()).add(phrase)
        # If two distinct commands sound the same, never guess which one to run.
        commands.update(
            (spoken, next(iter(targets)))
            for spoken, targets in aliases.items()
            if len(targets) == 1
        )
    # Vosk silently drops individual unknown words from a phrase. Skip the
    # entire variant instead, so incomplete commands cannot gain a new meaning.
    words = {w for p in commands for w in p.split()}
    missing = {word for word in words if lookup(word) < 0}
    commands = {
        p: target for p, target in commands.items() if missing.isdisjoint(p.split())
    }
    return json.dumps(
        sorted(set(commands) | {"jarvis", "[unk]"}), ensure_ascii=False
    ), commands
