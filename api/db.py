import os
from secrets import token_hex
from time import time

from sqlalchemy import (
    Column,
    ForeignKey,
    Integer,
    MetaData,
    String,
    Table,
    create_engine,
    event,
    select,
)

from api.schema_v1 import metadata as metadata
from api.schema_v1 import spaces, tables


class DomainError(ValueError):
    """User-facing validation error whose message is safe to return in HTTP 422."""


class CapacityError(RuntimeError):
    """Raised when active demo workspace capacity is exhausted."""


session_activity = Table(
    "session_activity",
    MetaData(),
    Column("space", String, ForeignKey("spaces.id"), primary_key=True),
    Column("last_seen", Integer, nullable=False),
)

MAX_SPACES = int(os.getenv("MAX_DEMO_SPACES", "200"))
SESSION_TTL_SECONDS = int(os.getenv("SESSION_TTL_SECONDS", str(30 * 86400)))
IDLE_PRUNE_SECONDS = 3600


def touch_space(conn, space_id):
    now = int(time())
    exists = conn.scalar(
        select(session_activity.c.space).where(session_activity.c.space == space_id)
    )
    if exists is None:
        conn.execute(session_activity.insert().values(space=space_id, last_seen=now))
    else:
        conn.execute(
            session_activity.update()
            .where(session_activity.c.space == space_id)
            .values(last_seen=now)
        )


def delete_space(conn, space_id):
    from api.auth import delete_auth_for_space

    for key in reversed(tables):
        conn.execute(tables[key].delete().where(tables[key].c.space == space_id))
    delete_auth_for_space(conn, space_id)
    conn.execute(session_activity.delete().where(session_activity.c.space == space_id))
    conn.execute(spaces.delete().where(spaces.c.id == space_id))


def prune_spaces(conn, keep_space=None):
    """Remove expired anonymous demo workspaces and bound total workspace growth."""
    now = int(time())
    expired = conn.scalars(
        select(session_activity.c.space).where(
            session_activity.c.last_seen < now - SESSION_TTL_SECONDS,
            session_activity.c.space != "sample",
        )
    ).all()
    for sid in expired:
        if sid != keep_space:
            delete_space(conn, sid)
    all_spaces = conn.scalars(select(spaces.c.id).where(spaces.c.id != "sample")).all()
    if len(all_spaces) < MAX_SPACES:
        return
    from api.auth import managers

    owned = set(conn.scalars(select(managers.c.space)).all())
    # Order idle tracked spaces oldest-first; untracked legacy spaces are treated as oldest.
    tracked = dict(conn.execute(select(session_activity.c.space, session_activity.c.last_seen)).all())
    candidates = [
        (tracked.get(sid, 0), sid)
        for sid in all_spaces
        if sid != keep_space and sid not in owned and tracked.get(sid, 0) < now - IDLE_PRUNE_SECONDS
    ]
    candidates.sort()
    overflow = len(all_spaces) - MAX_SPACES + 1
    for _, sid in candidates[:overflow]:
        delete_space(conn, sid)
    remaining = len(conn.scalars(select(spaces.c.id).where(spaces.c.id != "sample")).all())
    if remaining >= MAX_SPACES:
        raise CapacityError("Workspace capacity reached. Try again later.")

url = os.getenv("DATABASE_URL", "sqlite:///roster.db")
if url.startswith(("postgres://", "postgresql://")):
    url = "postgresql+psycopg://" + url.split("://", 1)[1]
engine = create_engine(
    url, pool_pre_ping=True, connect_args={"timeout": 20} if url.startswith("sqlite") else {}
)
if engine.dialect.name == "sqlite":

    @event.listens_for(engine, "connect")
    def enforce_keys(conn, _):
        conn.execute("PRAGMA foreign_keys=ON")


def uid():
    return token_hex(10)


class Store:
    """All data access includes the workspace, including foreign keys."""

    def __init__(self, conn, space):
        self.conn, self.space = conn, space

    def where(self, key):
        return tables[key].c.space == self.space

    def read(self, key):
        table = tables[key]
        rows = self.conn.execute(
            select(table).where(self.where(key)).order_by(table.c.id)
        ).mappings()
        return [{k: v for k, v in row.items() if k != "space"} for row in rows]

    def load(self):
        return {key: self.read(key) for key in tables if key != "history"}

    def insert(self, key, *rows):
        if rows:
            self.conn.execute(tables[key].insert(), [dict(row, space=self.space) for row in rows])

    def change(self, key, id, values):
        t = tables[key]
        stmt = t.delete() if values is None else t.update().values(**values)
        if not self.conn.execute(stmt.where(self.where(key), t.c.id == id)).rowcount:
            raise DomainError("Record no longer exists. Refresh this page.")

    def reset(self):
        for key in reversed(tables):
            self.conn.execute(tables[key].delete().where(self.where(key)))

    def revision(self):
        return self.conn.scalar(select(spaces.c.revision).where(spaces.c.id == self.space))

    def advance(self, version):
        updated = self.conn.execute(
            spaces.update()
            .where(spaces.c.id == self.space, spaces.c.revision == version)
            .values(revision=version + 1)
        )
        return updated.rowcount == 1
