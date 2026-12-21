import os
from collections import defaultdict, deque
from datetime import datetime
from hashlib import sha256
from pathlib import Path
from secrets import token_urlsafe
from threading import BoundedSemaphore, Lock
from time import monotonic
from typing import Annotated
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from fastapi import Cookie, FastAPI, HTTPException, Query, Request, Response
from fastapi import Path as Param
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from api.actions import execute, india_holidays, view
from api.auth import (
    ADMIN_ROLES,
    ALLOWED_ROLES,
    DEFAULT_REGISTER_ROLE,
    RESET_ROLES,
    create_session,
    current_manager,
    drop_session,
    dummy_verify,
    hash_password,
    last_update,
    log_event,
    managers,
    now_ist,
    public_manager,
    read_audit,
    summarize_command,
    verify_password,
)
from api.db import (
    CapacityError,
    DomainError,
    Store,
    engine,
    prune_spaces,
    spaces,
    tables,
    touch_space,
    uid,
)
from api.forms import Command
from api.responses import HistoryEntry, MonthView
from api.seed import sample_data, seed

IST = ZoneInfo("Asia/Kolkata")
REQUIRE_LOGIN = os.environ.get("REQUIRE_LOGIN") == "1"
OPS_DEMO_PASSWORD = os.getenv("OPS_DEMO_PASSWORD", "").strip()
if OPS_DEMO_PASSWORD and not 12 <= len(OPS_DEMO_PASSWORD) <= 128:
    raise ValueError("OPS_DEMO_PASSWORD must be 12–128 characters.")
_registration = os.getenv("ALLOW_PUBLIC_REGISTER")
ALLOW_PUBLIC_REGISTER = (
    _registration == "1" if _registration else not (REQUIRE_LOGIN or OPS_DEMO_PASSWORD)
)
TRUST_PROXY_HEADERS = os.environ.get("TRUST_PROXY_HEADERS") == "1"
ALLOWED_ORIGINS = frozenset(
    o.strip().rstrip("/")
    for o in os.environ.get("ALLOWED_ORIGINS", "").split(",")
    if o.strip()
)
HIDE_DOCS = REQUIRE_LOGIN or os.environ.get("DISABLE_DOCS", "1") == "1"
RATE_LIMIT_ENABLED = os.environ.get("RATE_LIMIT_ENABLED", "1") != "0"
MAX_RATE_KEYS = 4096
SOLVER_SEMAPHORE = BoundedSemaphore(max(1, int(os.environ.get("MAX_CONCURRENT_SOLVES", "2"))))


class RateLimiter:
    """Bounded in-memory sliding-window limiter (use an edge limiter for multi-replica prod)."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def allow(self, key: str, limit: int, window_seconds: int) -> bool:
        if not RATE_LIMIT_ENABLED:
            return True
        now = monotonic()
        cutoff = now - window_seconds
        with self._lock:
            if len(self._hits) >= MAX_RATE_KEYS and key not in self._hits:
                stale = [k for k, q in self._hits.items() if not q or q[-1] <= cutoff]
                for k in stale:
                    del self._hits[k]
                if len(self._hits) >= MAX_RATE_KEYS:
                    oldest_key = next(iter(self._hits))
                    del self._hits[oldest_key]
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                return False
            bucket.append(now)
            return True


LIMITER = RateLimiter()

app = FastAPI(
    title="RosterFlow",
    version="1.0",
    docs_url=None if HIDE_DOCS else "/docs",
    redoc_url=None if HIDE_DOCS else "/redoc",
    openapi_url=None if HIDE_DOCS else "/openapi.json",
)
app.add_middleware(GZipMiddleware, minimum_size=2000, compresslevel=4)
Month = Annotated[str, Param(pattern=r"^20[0-9]{2}-(0[1-9]|1[0-2])$")]
Session = Annotated[str | None, Cookie(alias="rf_session")]
ManagerToken = Annotated[str | None, Cookie(alias="rf_manager")]



class LoginBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    email: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=1, max_length=128)


class RegisterBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=3, max_length=120)
    role: str = Field(default=DEFAULT_REGISTER_ROLE, min_length=2, max_length=60)
    password: str = Field(min_length=12, max_length=128)


def _secure_cookie() -> bool:
    return os.environ.get("SECURE_COOKIE") == "1"


def _client_ip(request: Request) -> str:
    if TRUST_PROXY_HEADERS:
        fwd = request.headers.get("x-forwarded-for", "")
        if fwd:
            return fwd.split(",", 1)[0].strip()
    return request.client.host if request.client else "unknown"


def _enforce_rate(key: str, limit: int, window_seconds: int) -> None:
    if not LIMITER.allow(key, limit, window_seconds):
        raise HTTPException(429, "Too many requests. Please wait a moment and try again.")


def _origin_parts(url: str) -> tuple[str, str, int] | None:
    try:
        parsed = urlparse(url)
    except ValueError:
        return None
    scheme = (parsed.scheme or "").lower()
    host = (parsed.hostname or "").lower()
    if scheme not in ("http", "https") or not host:
        return None
    try:
        port = parsed.port or (443 if scheme == "https" else 80)
    except ValueError:
        return None
    return scheme, host, port


def digest(token):
    return sha256((token or "").encode()).hexdigest()


def same_origin(request):
    sec_fetch = (request.headers.get("sec-fetch-site") or "").strip().lower()
    if sec_fetch == "cross-site":
        return False
    origin = request.headers.get("origin")
    if not origin:
        return sec_fetch in ("", "same-origin", "none")
    origin_parts = _origin_parts(origin)
    if not origin_parts:
        return False
    if ALLOWED_ORIGINS:
        allowed_parts = {_origin_parts(o) for o in ALLOWED_ORIGINS}
        return origin_parts in allowed_parts
    raw_host = request.headers.get("host") or ""
    scheme = request.url.scheme.lower()
    if TRUST_PROXY_HEADERS:
        fwd_host = request.headers.get("x-forwarded-host", "")
        if fwd_host:
            raw_host = fwd_host.split(",", 1)[0].strip()
        fwd_proto = request.headers.get("x-forwarded-proto", "")
        if fwd_proto:
            scheme = fwd_proto.split(",", 1)[0].strip().lower()
    target_parts = _origin_parts(f"{scheme}://{raw_host}")
    if not target_parts:
        return False
    return origin_parts == target_parts


@app.exception_handler(RequestValidationError)
async def invalid_request(request, err):
    # Avoid returning raw input, including credentials and invalid request bodies.
    if request.url.path.startswith("/api/auth/"):
        return JSONResponse({"detail": "Check the account fields and password length."}, 422)
    errors = [{"loc": e["loc"], "msg": e["msg"]} for e in err.errors()]
    return JSONResponse({"detail": errors}, 422)


@app.middleware("http")
async def private(request, call_next):
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and request.url.path.startswith("/api/"):
        if not same_origin(request):
            return JSONResponse({"detail": "Cross-origin request blocked."}, status_code=403)
    res = await call_next(request)
    if request.url.path.startswith("/api/"):
        res.headers["Cache-Control"] = "private, no-store"
    res.headers["X-Content-Type-Options"] = "nosniff"
    res.headers["X-Frame-Options"] = "DENY"
    res.headers["Referrer-Policy"] = "no-referrer"
    res.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    res.headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; "
        "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'"
    )
    if _secure_cookie():
        res.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return res


@app.exception_handler(DomainError)
async def invalid_domain(request, err):
    return JSONResponse({"detail": str(err)}, status_code=422)


@app.exception_handler(CapacityError)
async def capacity_full(request, err):
    return JSONResponse({"detail": str(err)}, status_code=429)


@app.exception_handler(IntegrityError)
async def duplicate(request, err):
    return JSONResponse(
        {
            "detail": "Duplicate entry or invalid reference. Check the name, date and linked records."
        },
        status_code=409,
    )


@app.get("/api/health")
def health() -> dict[str, bool]:
    with engine.connect() as conn:
        conn.execute(select(spaces.c.id).limit(1))
    return {"ready": True}


@app.get("/api/clock")
def clock() -> dict[str, str]:
    now = datetime.now(IST)
    return {
        "timezone": "Asia/Kolkata",
        "today": now.date().isoformat(),
        "now": now.isoformat(timespec="seconds"),
    }


@app.get("/api/holidays/india")
def live_india_holidays(
    year: Annotated[int, Query(ge=2000, le=2099)],
    state: Annotated[str, Query(max_length=2)] = "",
) -> dict[str, object]:
    rows = india_holidays(year, state)
    return {
        "country": "IN",
        "year": year,
        "state": state.strip().upper(),
        "source": "python-holidays (India gazetted & state calendar)",
        "count": len(rows),
        "holidays": rows,
    }


def workspace(conn, token):
    if not token:
        raise HTTPException(401, "Workspace expired. Reload to continue.")
    s = Store(conn, digest(token))
    if s.revision() is None:
        raise HTTPException(401, "Workspace expired. Reload to continue.")
    return s


def _create_workspace(conn, request: Request, response: Response) -> tuple[Store, int]:
    _enforce_rate(f"space:{_client_ip(request)}", 30, 60)
    prune_spaces(conn)
    token = token_urlsafe(32)
    s = Store(conn, digest(token))
    revision = 1
    conn.execute(spaces.insert().values(id=s.space, revision=revision))
    touch_space(conn, s.space)
    seed(s)
    if OPS_DEMO_PASSWORD:
        conn.execute(
            managers.insert().values(
                space=s.space,
                id="mgr_" + uid()[:10],
                name="Roster Manager",
                email="manager@rosterflow.local",
                role=DEFAULT_REGISTER_ROLE,
                password_hash=hash_password(OPS_DEMO_PASSWORD),
                created_at=now_ist(),
            )
        )
    response.set_cookie(
        "rf_session",
        token,
        max_age=2592000,
        httponly=True,
        secure=_secure_cookie(),
        samesite="lax",
    )
    return s, revision


def _require_manager(conn, space: str, manager_token: str | None):
    mgr = current_manager(conn, space, manager_token)
    if mgr is None:
        if manager_token:
            # Persist deletion of an expired session row before aborting with 401.
            conn.commit()
        raise HTTPException(401, "Sign in as an operations manager to continue.")
    return mgr


def _can_register(conn, space):
    # A guest may only initialise a pristine, manager-free sample workspace.
    return (
        ALLOW_PUBLIC_REGISTER
        and conn.scalar(select(spaces.c.revision).where(spaces.c.id == space)) == 1
        and conn.scalar(select(managers.c.id).where(managers.c.space == space).limit(1)) is None
    )


def _read_view(conn, store, manager_token, month, revision):
    if REQUIRE_LOGIN:
        _require_manager(conn, store.space, manager_token)
    elif not current_manager(conn, store.space, manager_token):
        return view(sample_data(), month, 1)
    data = store.load()
    if store.revision() != revision:
        raise HTTPException(409, "Roster changed during loading. Retry.")
    return view(data, month, revision)


def _profile(conn, space, mgr):
    latest = None
    if mgr or not REQUIRE_LOGIN:
        latest = last_update(conn, space)
        if latest and not mgr:
            latest = {"created_at": latest["created_at"]}
    return {
        "signedIn": mgr is not None,
        "requireLogin": REQUIRE_LOGIN,
        "allowPublicRegister": _can_register(conn, space),
        "user": mgr,
        "lastUpdate": latest,
    }


def _set_manager_cookie(response: Response, raw_token: str) -> None:
    response.set_cookie(
        "rf_manager",
        raw_token,
        max_age=2592000,
        httponly=True,
        secure=_secure_cookie(),
        samesite="lax",
    )


@app.get("/api/auth/me")
def auth_me(
    request: Request,
    response: Response,
    token: Session = None,
    manager_token: ManagerToken = None,
) -> dict[str, object]:
    with engine.begin() as conn:
        s = Store(conn, digest(token)) if token else None
        if s is None or s.revision() is None:
            s, _ = _create_workspace(conn, request, response)
        mgr = current_manager(conn, s.space, manager_token)
        return _profile(conn, s.space, mgr)


@app.post("/api/auth/login")
def auth_login(
    body: LoginBody,
    request: Request,
    response: Response,
    token: Session = None,
    manager_token: ManagerToken = None,
) -> dict[str, object]:
    ip = _client_ip(request)
    email = body.email.lower()
    _enforce_rate(f"login-ip:{ip}", 30, 60)
    _enforce_rate(f"login:{ip}:{email}", 10, 60)
    with engine.begin() as conn:
        s = workspace(conn, token)
        row = (
            conn.execute(
                select(managers).where(
                    managers.c.space == s.space, managers.c.email == email
                )
            )
            .mappings()
            .first()
        )
        if not row:
            dummy_verify(body.password)
            raise HTTPException(401, "Invalid email or password.")
        if not verify_password(body.password, row["password_hash"]):
            raise HTTPException(401, "Invalid email or password.")
        drop_session(conn, s.space, manager_token)
        new_token = create_session(conn, s.space, row["id"])
        user = public_manager(row)
        log_event(
            conn,
            s.space,
            "login",
            user["name"],
            user["email"],
            "login",
            detail=f"Signed in ({user['role']})",
        )
        _set_manager_cookie(response, new_token)
        return _profile(conn, s.space, user)


@app.post("/api/auth/register")
def auth_register(
    body: RegisterBody,
    request: Request,
    response: Response,
    token: Session = None,
    manager_token: ManagerToken = None,
) -> dict[str, object]:
    _enforce_rate(f"register:{_client_ip(request)}", 10, 300)
    with engine.begin() as conn:
        s = workspace(conn, token)
        actor = current_manager(conn, s.space, manager_token)
        is_admin = actor is not None and actor["role"] in ADMIN_ROLES
        if not is_admin and not _can_register(conn, s.space):
            raise HTTPException(
                403, "Registration is disabled. Ask an administrator for an account."
            )
        email = body.email.lower()
        if "@" not in email or "." not in email.split("@", 1)[-1]:
            raise DomainError("Enter a valid email address.")
        assigned_role = (
            body.role if (is_admin and body.role in ALLOWED_ROLES) else DEFAULT_REGISTER_ROLE
        )
        exists = conn.scalar(
            select(managers.c.id).where(
                managers.c.space == s.space, managers.c.email == email
            )
        )
        if exists is not None:
            raise HTTPException(409, "Could not register account. Check your details or sign in.")
        # A unique per-space primary key serialises concurrent first registrations.
        mid = "mgr_" + uid()[:10] if is_admin else "owner"
        conn.execute(
            managers.insert().values(
                space=s.space,
                id=mid,
                name=body.name,
                email=email,
                role=assigned_role,
                password_hash=hash_password(body.password),
                created_at=now_ist(),
            )
        )
        drop_session(conn, s.space, manager_token)
        new_token = create_session(conn, s.space, mid)
        user = dict(id=mid, name=body.name, email=email, role=assigned_role)
        log_event(
            conn,
            s.space,
            "register",
            user["name"],
            user["email"],
            "register",
            detail=f"Created account & signed in ({user['role']})",
        )
        _set_manager_cookie(response, new_token)
        return _profile(conn, s.space, user)


@app.post("/api/auth/logout")
def auth_logout(
    response: Response, token: Session = None, manager_token: ManagerToken = None
) -> dict[str, object]:
    with engine.begin() as conn:
        s = workspace(conn, token)
        mgr = current_manager(conn, s.space, manager_token)
        drop_session(conn, s.space, manager_token)
        if mgr:
            log_event(
                conn,
                s.space,
                "logout",
                mgr["name"],
                mgr["email"],
                "logout",
                detail="Signed out",
            )
        response.delete_cookie(
            "rf_manager", httponly=True, secure=_secure_cookie(), samesite="lax"
        )
        return _profile(conn, s.space, None)


@app.get("/api/audit")
def get_audit(token: Session = None, manager_token: ManagerToken = None) -> dict[str, object]:
    with engine.begin() as conn:
        s = workspace(conn, token)
        _require_manager(conn, s.space, manager_token)
        return read_audit(conn, s.space)


@app.get("/api/rosters/{month}", response_model=MonthView)
def roster(
    month: Month,
    request: Request,
    response: Response,
    token: Session = None,
    manager_token: ManagerToken = None,
):
    """First request creates a private copy in demo mode. Filtering is local to the returned month."""
    with engine.begin() as conn:
        s = Store(conn, digest(token)) if token else None
        revision = s.revision() if s is not None else None
        if revision is None:
            if REQUIRE_LOGIN:
                raise HTTPException(401, "Sign in as an operations manager to continue.")
            s, revision = _create_workspace(conn, request, response)
        else:
            touch_space(conn, s.space)
        return _read_view(conn, s, manager_token, month, revision)


@app.post("/api/rosters/{month}", response_model=MonthView)
def update(
    month: Month,
    cmd: Command,
    token: Session = None,
    manager_token: ManagerToken = None,
):
    """Save or remove a record, preview changes, generate, validate, finalise or restore."""
    if cmd.op == "validate":
        # Read-only recheck avoids taking a write lock or failing on concurrent edits.
        with engine.begin() as conn:
            s = workspace(conn, token)
            return _read_view(conn, s, manager_token, month, s.revision())
    with engine.begin() as conn:
        s = workspace(conn, token)
        mgr = _require_manager(conn, s.space, manager_token)
        if cmd.op == "reset" and mgr["role"] not in RESET_ROLES:
            raise HTTPException(403, "Only an operations manager can restore the workspace.")
        if cmd.op == "generate":
            _enforce_rate(f"gen:{s.space}", 10, 60)
        if not s.advance(cmd.revision):
            raise HTTPException(409, "Another tab saved changes. Reload before trying again.")
        if cmd.op == "generate":
            if not SOLVER_SEMAPHORE.acquire(timeout=0.5):
                raise HTTPException(429, "Solver busy. Retry in a few seconds.")
            try:
                result = execute(s, month, cmd)
            finally:
                SOLVER_SEMAPHORE.release()
        else:
            result = execute(s, month, cmd)
        if cmd.preview:
            conn.rollback()
            result["revision"] = cmd.revision
        else:
            touch_space(conn, s.space)
            log_event(
                conn,
                s.space,
                "update",
                mgr["name"],
                mgr["email"],
                cmd.op,
                month=month,
                revision=result["revision"],
                detail=summarize_command(cmd, result["records"]),
            )
        return result


@app.get("/api/rosters/{month}/history", response_model=list[HistoryEntry])
def history(month: Month, token: Session = None, manager_token: ManagerToken = None):
    with engine.begin() as conn:
        s = workspace(conn, token)
        _require_manager(conn, s.space, manager_token)
        t = tables["history"]
        return (
            conn.execute(
                select(t.c.revision, t.c.action, t.c.payload)
                .where(s.where("history"), t.c.month == month)
                .order_by(t.c.revision.desc())
            )
            .mappings()
            .all()
        )


class RosterStaticFiles(StaticFiles):
    async def get_response(self, path, scope):
        # Next exports each page as route.html alongside its navigation payloads.
        if path in {"overview", "roster", "coverage", "people", "brands", "availability"}:
            path += ".html"
        return await super().get_response(path, scope)


folder = Path(__file__).resolve().parents[1] / "web" / "out"
if folder.exists():
    app.mount("/", RosterStaticFiles(directory=folder, html=True), name="web")
