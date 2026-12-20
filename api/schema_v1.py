from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    MetaData,
    String,
    Table,
    UniqueConstraint,
)
from sqlalchemy import Column as C

metadata = MetaData()
spaces = Table(
    "spaces", metadata, C("id", String, primary_key=True), C("revision", Integer, nullable=False)
)
tables = {}


def entity(name, *columns, refs=None):
    fks = [
        ForeignKeyConstraint(["space", key], [target + ".space", target + ".id"])
        for key, target in (refs or {}).items()
    ]
    tables[name] = Table(
        name,
        metadata,
        C("space", String, ForeignKey("spaces.id"), primary_key=True),
        C("id", String, primary_key=True),
        *columns,
        *fks,
    )


def field(name, kind=String):
    return C(name, kind, nullable=False)


def named():
    return [field("name"), field("active", Boolean), UniqueConstraint("space", "name")]


def interval():
    return [field("start"), field("finish"), CheckConstraint("start < finish")]


def schedule():
    return [field("days", JSON), field("holidays", Boolean)]


entity("pods", *named())
entity(
    "people",
    *named(),
    field("pod"),
    field("off", JSON),
    field("preferred", JSON),
    *interval(),
    refs={"pod": "pods"},
)
entity(
    "leads",
    field("pod"),
    field("person"),
    UniqueConstraint("space", "pod"),
    UniqueConstraint("space", "person"),
    refs={"pod": "pods", "person": "people"},
)
entity("brands", *named(), *schedule())
entity("processes", *named(), field("description"))
entity(
    "services",
    field("active", Boolean),
    field("brand"),
    field("process"),
    field("inherit", Boolean),
    *schedule(),
    *interval(),
    field("minimum", Integer),
    field("target", Integer),
    field("weekday", JSON),
    CheckConstraint("minimum >= 0 AND target >= minimum"),
    UniqueConstraint("space", "brand", "process", "start", "finish"),
    refs={"brand": "brands", "process": "processes"},
)
entity(
    "rules",
    field("service"),
    field("day"),
    field("open", Boolean),
    field("minimum", Integer),
    CheckConstraint("minimum >= 0"),
    UniqueConstraint("space", "service", "day"),
    refs={"service": "services"},
)
entity("holidays", field("name"), field("day"), UniqueConstraint("space", "day"))
entity(
    "allocations",
    field("person"),
    field("service"),
    field("role"),
    field("since"),
    field("until"),
    CheckConstraint("since <= until"),
    UniqueConstraint("space", "person", "service", "since"),
    refs={"person": "people", "service": "services"},
)
entity(
    "availability",
    field("person"),
    field("kind"),
    field("status"),
    field("since"),
    field("until"),
    *interval(),
    CheckConstraint("since <= until"),
    refs={"person": "people"},
)
entity("rosters", field("status"), field("solver"))
entity(
    "duties",
    field("month"),
    field("day"),
    field("service"),
    field("person"),
    *interval(),
    field("source"),
    UniqueConstraint("space", "month", "day", "service", "person"),
    refs={"person": "people", "service": "services", "month": "rosters"},
)
entity(
    "history", field("revision", Integer), field("month"), field("action"), field("payload", JSON)
)
