from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Text = Annotated[str, Field(min_length=1, max_length=80)]
Clock = Annotated[str, Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")]
Count = Annotated[int, Field(ge=0, le=100)]
Weekday = Annotated[int, Field(ge=0, le=6)]


class Form(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    @model_validator(mode="after")
    def check(self):
        if hasattr(self, "start") and self.start >= self.finish:
            raise ValueError("End must be after start. Split overnight work into separate days.")
        if hasattr(self, "since") and self.since > self.until:
            raise ValueError("End date must be on or after the start date.")
        if hasattr(self, "target") and self.target < self.minimum:
            raise ValueError("Target must be at least the minimum.")
        for field_name in ("days", "off", "preferred"):
            if hasattr(self, field_name):
                vals = getattr(self, field_name)
                if len(vals) != len(set(vals)):
                    raise ValueError(f"Duplicate weekday selected in {field_name}.")
        if hasattr(self, "off") and hasattr(self, "preferred"):
            overlap = set(self.off) & set(self.preferred)
            if overlap:
                raise ValueError(
                    "A weekday cannot be both a fixed weekly off and a preferred off."
                )
        return self


class Named(Form):
    name: Text
    active: bool = True


class Calendar(Form):
    days: list[Weekday]
    holidays: bool


class Interval(Form):
    start: Clock
    finish: Clock


class Dates(Form):
    since: date
    until: date


class Person(Named, Interval):
    pod: Text
    off: list[Weekday] = Field(min_length=1)
    preferred: list[Weekday]


class Lead(Form):
    pod: Text
    person: Text


class Brand(Named, Calendar):
    pass


class Process(Named):
    description: str = Field(max_length=160)


class Service(Interval, Calendar):
    brand: Text
    process: Text
    active: bool = True
    inherit: bool
    minimum: Count
    target: Count
    weekday: dict[Annotated[str, Field(pattern="^[0-6]$")], Count]


class Rule(Form):
    day: date
    service: Text
    open: bool
    minimum: Count


class Holiday(Form):
    name: Text
    day: date


class Allocation(Dates):
    service: Text
    person: Text
    role: Literal["Regular", "Backup"]


class Absence(Dates, Interval):
    person: Text
    kind: Literal["Leave", "Comp-off", "Unavailable"]
    status: Literal["pending", "approved", "cancelled"]


class Duty(Form):
    day: date
    person: Text
    service: Text


forms = {
    "people": Person,
    "pods": Named,
    "leads": Lead,
    "brands": Brand,
    "services": Service,
    "processes": Process,
    "rules": Rule,
    "holidays": Holiday,
    "allocations": Allocation,
    "availability": Absence,
    "duties": Duty,
}


class Command(Form):
    revision: int
    preview: bool = False
    op: Literal[
        "save", "remove", "generate", "finalise", "reset", "validate", "sync_holidays"
    ]
    table: (
        Literal[
            "people",
            "pods",
            "leads",
            "brands",
            "services",
            "processes",
            "rules",
            "holidays",
            "allocations",
            "availability",
            "duties",
        ]
        | None
    ) = None
    id: Text | None = None
    data: (
        Person
        | Lead
        | Brand
        | Process
        | Named
        | Service
        | Rule
        | Holiday
        | Allocation
        | Absence
        | Duty
        | None
    ) = None
    confirm: bool = False
    year: int | None = Field(default=None, ge=2000, le=2099)
    state: str | None = Field(default=None, max_length=2)
