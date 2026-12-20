"""Response shapes exposed in the generated OpenAPI reference."""

from typing import Any, NotRequired, TypedDict


class Roster(TypedDict):
    id: str
    status: str
    solver: str


class Assignment(TypedDict):
    id: str
    day: str
    person: str
    service: str
    month: str
    start: str
    finish: str
    source: str
    reason: NotRequired[str]
    blocking: NotRequired[bool]


class Reason(TypedDict):
    person: str
    reason: str


class Candidate(TypedDict):
    person: str
    role: str
    notes: list[str]
    load: int


class Block(TypedDict):
    day: str
    brand: str
    process: str
    service: str
    start: str
    finish: str
    holiday: str
    active: bool
    open: bool
    minimum: int
    target: int
    roles: dict[str, str]
    assigned: list[Assignment]
    invalid: list[Assignment]
    removed: list[Assignment]
    excluded: list[Reason]
    warnings: list[Reason]
    suggestions: list[Candidate]
    missing: int
    covered: int
    blocking: bool


class Counts(TypedDict):
    open: int
    required: int
    covered: int
    missing: int
    conflicts: int
    warnings: int


class Effect(TypedDict):
    month: str
    count: int
    changes: list[dict[str, Any]]
    metrics: Counts


class MonthView(TypedDict):
    revision: int
    month: str
    dates: list[str]
    roster: Roster | None
    records: dict[str, list[dict[str, Any]]]
    metrics: Counts
    blocks: list[Block]
    effects: NotRequired[list[Effect]]


class HistoryEntry(TypedDict):
    revision: int
    action: str
    payload: dict[str, Any]
