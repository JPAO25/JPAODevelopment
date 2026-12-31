"""Pure rules, tested without a server (core/engineering/api-design.md): validation, paging and the per-caller limit."""
import time
import unicodedata

MAX_TITLE = 200
MAX_PAGE = 50


class ApiError(Exception):
    """An error that's part of the contract: a stable code, an HTTP status and a message safe to show."""

    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def clean_title(raw):
    """Normalise, then judge (security baseline rule 25): a non-empty title of at most MAX_TITLE characters, no control characters."""
    if not isinstance(raw, str):
        raise ApiError(400, "bad_title", "title must be text")
    title = unicodedata.normalize("NFC", raw).strip()
    if not title or len(title) > MAX_TITLE:
        raise ApiError(400, "bad_title", f"title must be 1 to {MAX_TITLE} characters")
    if any(unicodedata.category(c) == "Cc" for c in title):
        raise ApiError(400, "bad_title", "title must not contain control characters")
    return title


def page_size(raw, default=20):
    """A page size from the query, never more than MAX_PAGE (no unbounded responses)."""
    if raw in (None, ""):
        return default
    text = str(raw)
    if not (text.isascii() and text.isdigit() and len(text) <= 9):  # isdigit() alone takes "²", which int() refuses
        raise ApiError(400, "bad_limit", "limit must be a whole number")
    return max(1, min(int(text), MAX_PAGE))


class Limiter:
    """At most `per_minute` calls a minute from one caller; over the limit is 'too many requests'."""

    def __init__(self, per_minute, clock=time.monotonic):
        self.per_minute, self.clock, self.calls = per_minute, clock, {}

    def check(self, caller):
        now = self.clock()
        recent = [t for t in self.calls.get(caller, []) if now - t < 60]
        if len(recent) >= self.per_minute:
            self.calls[caller] = recent
            raise ApiError(429, "too_many_requests", "too many requests; try again in a minute")
        recent.append(now)
        self.calls[caller] = recent
