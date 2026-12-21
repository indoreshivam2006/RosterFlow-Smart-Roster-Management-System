"""Team operations manager accounts, scrypt password hashing, and audit logging."""

import hashlib
import hmac
import os
from datetime import datetime
from secrets import token_hex, token_urlsafe
from time import time
from zoneinfo import ZoneInfo

from sqlalchemy import (
    Column,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    MetaData,
    String,
    Table,
    UniqueConstraint,
    select,
)

from api.db import uid

IST = ZoneInfo("Asia/Kolkata")
auth_meta = MetaData()

SCRYPT_N = 16384
SCRYPT_R = 8
SCRYPT_P = 1
MANAGER_SESSION_TTL_SECONDS = int(os.getenv("MANAGER_SESSION_TTL_SECONDS", str(30 * 86400)))
MANAGER_SESSION_IDLE_SECONDS = int(os.getenv("MANAGER_SESSION_IDLE_SECONDS", str(7 * 86400)))
SESSION_TOUCH_INTERVAL_SECONDS = 60
MAX_AUDIT_ROWS = int(os.getenv("MAX_AUDIT_ROWS", "500"))
DEFAULT_REGISTER_ROLE = "Operations Manager"
ADMIN_ROLES = frozenset({"Operations Manager"})
RESET_ROLES = frozenset({"Operations Manager"})
ALLOWED_ROLES = frozenset({"Operations Manager"})

managers = Table(
    "managers",
    auth_meta,
    Column("space", String, ForeignKey("spaces.id"), primary_key=True),
    Column("id", String, primary_key=True),
    Column("name", String, nullable=False),
    Column("email", String, nullable=False),
    Column("role", String, nullable=False),
    Column("password_hash", String, nullable=False),
    Column("created_at", String, nullable=False),
    UniqueConstraint("space", "email"),
)
manager_sessions = Table(
    "manager_sessions",
    auth_meta,
    Column("token_hash", String, primary_key=True),
    Column("space", String, ForeignKey("spaces.id"), nullable=False),
    Column("manager_id", String, nullable=False),
    Column("created_at", String, nullable=False),
    Column("expires_at", Integer, nullable=False),
    Column("last_seen", Integer, nullable=False),
    ForeignKeyConstraint(
        ["space", "manager_id"],
        ["managers.space", "managers.id"],
        name="fk_manager_sessions_manager",
    ),
)
audit_log = Table(
    "audit_log",
    auth_meta,
    Column("id", String, primary_key=True),
    Column("space", String, ForeignKey("spaces.id"), nullable=False),
    Column("kind", String, nullable=False),
    Column("actor_name", String, nullable=False),
    Column("actor_email", String, nullable=False),
    Column("action", String, nullable=False),
    Column("month", String, nullable=False),
    Column("revision", Integer, nullable=False),
    Column("detail", String, nullable=False),
    Column("created_at", String, nullable=False),
)

def now_ist() -> str:
    return datetime.now(IST).isoformat(timespec="seconds")


def hash_password(password: str) -> str:
    salt = token_hex(16)
    dk = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
    )
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        parts = stored.split("$")
        if len(parts) == 6 and parts[0] == "scrypt":
            _, n_s, r_s, p_s, salt, expected = parts
            n, r, p = int(n_s), int(r_s), int(p_s)
            if not (1024 <= n <= 1048576 and (n & (n - 1)) == 0 and 1 <= r <= 32 and 1 <= p <= 8):
                return False
        elif len(parts) == 3 and parts[0] == "scrypt":
            # Legacy v3 hash format without encoded cost parameters.
            _, salt, expected = parts
            n, r, p = SCRYPT_N, SCRYPT_R, SCRYPT_P
        else:
            return False
        dk = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt.encode("utf-8"),
            n=n,
            r=r,
            p=p,
        )
        return hmac.compare_digest(dk.hex(), expected)
    except (ValueError, TypeError):
        return False


_DUMMY_HASH = hash_password(token_hex(24))


def dummy_verify(password: str) -> None:
    """Spend comparable scrypt time when an email does not exist."""
    verify_password(password, _DUMMY_HASH)


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def public_manager(row) -> dict[str, str]:
    return dict(id=row["id"], name=row["name"], email=row["email"], role=row["role"])


def prune_expired_sessions(conn, space: str, now_ts: int | None = None) -> None:
    now_ts = int(time()) if now_ts is None else now_ts
    idle_cutoff = now_ts - MANAGER_SESSION_IDLE_SECONDS
    conn.execute(
        manager_sessions.delete().where(
            manager_sessions.c.space == space,
            (manager_sessions.c.expires_at <= now_ts)
            | (manager_sessions.c.last_seen < idle_cutoff),
        )
    )


def current_manager(conn, space: str, raw_token: str | None):
    if not raw_token:
        return None
    now_ts = int(time())
    digest = token_digest(raw_token)
    sess = conn.execute(
        select(
            manager_sessions.c.manager_id,
            manager_sessions.c.expires_at,
            manager_sessions.c.last_seen,
        ).where(
            manager_sessions.c.token_hash == digest,
            manager_sessions.c.space == space,
        )
    ).first()
    if not sess:
        return None
    if sess.expires_at <= now_ts or sess.last_seen + MANAGER_SESSION_IDLE_SECONDS <= now_ts:
        conn.execute(
            manager_sessions.delete().where(
                manager_sessions.c.token_hash == digest,
                manager_sessions.c.space == space,
            )
        )
        return None
    row = (
        conn.execute(
            select(managers).where(
                managers.c.space == space, managers.c.id == sess.manager_id
            )
        )
        .mappings()
        .first()
    )
    if not row:
        return None
    if now_ts - sess.last_seen >= SESSION_TOUCH_INTERVAL_SECONDS:
        conn.execute(
            manager_sessions.update()
            .where(manager_sessions.c.token_hash == digest, manager_sessions.c.space == space)
            .values(last_seen=now_ts)
        )
    return public_manager(row)


def create_session(conn, space: str, manager_id: str) -> str:
    now_ts = int(time())
    prune_expired_sessions(conn, space, now_ts)
    raw = token_urlsafe(32)
    conn.execute(
        manager_sessions.insert().values(
            token_hash=token_digest(raw),
            space=space,
            manager_id=manager_id,
            created_at=now_ist(),
            expires_at=now_ts + MANAGER_SESSION_TTL_SECONDS,
            last_seen=now_ts,
        )
    )
    return raw


def drop_session(conn, space: str, raw_token: str | None) -> None:
    if raw_token:
        conn.execute(
            manager_sessions.delete().where(
                manager_sessions.c.token_hash == token_digest(raw_token),
                manager_sessions.c.space == space,
            )
        )


def log_event(
    conn,
    space: str,
    kind: str,
    actor_name: str,
    actor_email: str,
    action: str,
    month: str = "",
    revision: int = 0,
    detail: str = "",
) -> None:
    conn.execute(
        audit_log.insert().values(
            id=uid(),
            space=space,
            kind=kind,
            actor_name=actor_name,
            actor_email=actor_email,
            action=action,
            month=month,
            revision=revision,
            detail=detail,
            created_at=now_ist(),
        )
    )
    stale_ids = conn.scalars(
        select(audit_log.c.id)
        .where(audit_log.c.space == space)
        .order_by(audit_log.c.created_at.desc(), audit_log.c.id.desc())
        .offset(MAX_AUDIT_ROWS)
    ).all()
    if stale_ids:
        conn.execute(
            audit_log.delete().where(audit_log.c.space == space, audit_log.c.id.in_(stale_ids))
        )


def summarize_command(cmd, records: dict) -> str:
    if cmd.op == "generate":
        return "Generated monthly roster draft"
    if cmd.op == "finalise":
        return "Finalised monthly roster snapshot"
    if cmd.op == "sync_holidays":
        region = f" ({cmd.state.upper()})" if cmd.state else " (All India)"
        return f"Synced {cmd.year} India holidays{region}"
    if cmd.op == "reset":
        return "Reset workspace data"
    verb = "Removed" if cmd.op == "remove" else "Updated" if cmd.id else "Added"
    tbl = cmd.table or "record"
    label = ""
    if cmd.data is not None:
        d = cmd.data.model_dump(mode="json")
        if d.get("name"):
            label = str(d["name"])
        elif d.get("person"):
            person = next((p["name"] for p in records.get("people", []) if p["id"] == d["person"]), d["person"])
            if d.get("kind"):
                label = f"{d.get('status', '')} {d['kind']} for {person} ({d.get('since', '')})".strip()
            else:
                label = f"{person} ({d.get('day', d.get('since', ''))})"
        elif d.get("day"):
            label = str(d["day"])
    return f"{verb} {tbl}" + (f": {label}" if label else "")


def last_update(conn, space: str) -> dict | None:
    row = conn.execute(
        select(audit_log)
        .where(audit_log.c.space == space, audit_log.c.kind == "update")
        .order_by(audit_log.c.revision.desc())
        .limit(1)
    ).mappings().first()
    return {k: v for k, v in row.items() if k != 'space'} if row else None


def read_audit(conn, space: str) -> dict:
    rows = (
        conn.execute(
            select(audit_log)
            .where(audit_log.c.space == space)
            .order_by(audit_log.c.created_at.desc(), audit_log.c.revision.desc(), audit_log.c.id.desc())
            .limit(80)
        )
        .mappings()
        .all()
    )
    items = [{k: v for k, v in r.items() if k != "space"} for r in rows]
    updates = [r for r in items if r["kind"] == "update"]
    logins = [r for r in items if r["kind"] in ("login", "register", "logout")]
    return {
        "lastUpdate": last_update(conn, space),
        "updates": updates[:40],
        "logins": logins[:40],
    }


def delete_auth_for_space(conn, space: str) -> None:
    conn.execute(audit_log.delete().where(audit_log.c.space == space))
    conn.execute(manager_sessions.delete().where(manager_sessions.c.space == space))
    conn.execute(managers.delete().where(managers.c.space == space))
