from collections import Counter, defaultdict

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event

from api import db, main
from api.domain import index, metrics
from api.seed import seed

DAY = "2027-01-11"
JAN = "/api/rosters/2027-01"


@pytest.fixture
def visitor(tmp_path, monkeypatch):
    engine = create_engine("sqlite:///" + str(tmp_path / "test.db"))

    @event.listens_for(engine, "connect")
    def keys(conn, _):
        conn.execute("PRAGMA foreign_keys=ON")

    monkeypatch.setattr(main, "engine", engine)
    monkeypatch.setattr(db, "engine", engine)
    monkeypatch.setattr(main, "REQUIRE_LOGIN", False)
    monkeypatch.setattr(main, "ALLOW_PUBLIC_REGISTER", True)
    monkeypatch.setattr(main, "OPS_DEMO_PASSWORD", "")
    monkeypatch.setenv("SECURE_COOKIE", "0")
    main.LIMITER._hits.clear()
    command.upgrade(Config("alembic.ini"), "head")
    with TestClient(main.app) as c:
        yield c
    engine.dispose()


def sign_in(c):
    from secrets import token_urlsafe

    c.get("/api/auth/me")
    response = c.post("/api/auth/register", json={
        "name": "Test Manager", "email": "test@example.com", "password": token_urlsafe(18)
    })
    assert response.status_code == 200


@pytest.fixture
def client(visitor):
    sign_in(visitor)
    return visitor


def post(c, revision, op="save", code=200, url=JAN, **args):
    res = c.post(url, json=dict(op=op, revision=revision, **args))
    assert res.status_code == code, res.text[:400]
    return res.json()


def leave(person, day=DAY, **overrides):
    return dict(
        table="availability",
        data=dict(
            dict(
                person=person,
                kind="Leave",
                status="approved",
                start="00:00",
                finish="23:59",
                since=day,
                until=day,
            ),
            **overrides,
        ),
    )


def duty(sid, pid="priya", day=DAY):
    return dict(table="duties", data=dict(person=pid, day=day, service=sid))


def block(d, sid, day=DAY):
    return next(b for b in d["blocks"] if b["service"] == sid and b["day"] == day)


def example(d):
    return metrics([block(d, sid) for sid in ["river-CS", "river-ACC", "grove-CS"]])["covered"]


def test_clean_seed_and_regeneration(client):
    c = client
    assert c.get("/api/health").json()["ready"]
    d = c.get(JAN).json()
    r = d["records"]
    assert (len(r["people"]), len(r["brands"]), len(r["pods"]), len(r["leads"])) == (30, 20, 4, 4)
    assert sorted(Counter(p["pod"] for p in r["people"]).values()) == [7, 7, 8, 8]
    assert all(index(r["people"])[lead["person"]]["pod"] == lead["pod"] for lead in r["leads"])
    owners = defaultdict(set)
    for a in r["allocations"]:
        if a["role"] == "Regular":
            owners[index(r["services"])[a["service"]]["brand"]].add(a["person"])
    assert Counter(map(len, owners.values())) == {1: 16, 3: 4}
    assert len(set(index(r["people"])) - set.union(*owners.values())) == 2
    assert len(d["dates"]) == 31 and d["metrics"]["required"] == d["metrics"]["covered"] == 811
    with db.engine.begin() as conn:
        s = db.Store(conn, main.digest(c.cookies["rf_session"]))
        seed(s)
        seed(s)
        assert len(s.read("duties")) == 829
    post(c, 1, "generate", 422)
    for rev in (1, 2):
        actual = post(c, rev, "generate", confirm=True)
        assert actual["blocks"] == d["blocks"]
        assert actual["roster"]["solver"] == "OPTIMAL"


def test_leave_repair_lock_snapshot_and_isolation(client):
    c = client
    b = TestClient(main.app)
    assert example(c.get(JAN).json()) == example(b.get(JAN).json()) == 4
    sign_in(b)
    preview = post(c, 1, preview=True, **leave("rahul"))
    assert example(preview) == 2 and preview["effects"][0]["count"] == 2
    assert example(c.get(JAN).json()) == 4
    d = post(c, 1, **leave("rahul"))
    assert example(d) == 2 and d["metrics"]["covered"] == 809
    assert example(b.get(JAN).json()) == 4
    post(b, 1, "reset", confirm=True)
    assert example(c.get(JAN).json()) == 2
    post(c, 2, "finalise", 422)
    assert example(post(c, 2, **duty("river-CS"))) == 3
    post(c, 2, code=409, **duty("river-ACC"))
    assert example(post(c, 3, **duty("river-ACC"))) == 4
    assert post(c, 4, "finalise")["roster"]["status"] == "Finalised"
    conflict = post(c, 5, **leave("priya"))
    assert conflict["roster"]["status"] == "Revised draft"
    assert block(conflict, "river-CS")["invalid"][0]["person"] in ("priya", "rahul")
    assert any(a["blocking"] for a in block(conflict, "river-CS")["invalid"])
    snapshot = c.get(JAN + "/history").json()[1]["payload"]
    assert snapshot["metrics"]["covered"] == 811
    cancelled = next(a for a in d["records"]["availability"] if a["person"] == "rahul")
    result = post(c, 6, id=cancelled["id"], **leave("rahul", status="cancelled"))
    assert example(result) == 4 and result["metrics"]["conflicts"] == 2
    post(c, 7, "finalise", 422)


def test_cancel_with_replacement(client):
    c = client
    c.get(JAN)
    d = post(c, 1, **leave("rahul"))
    post(c, 2, **duty("river-CS"))
    original = next(a for a in d["records"]["availability"] if a["person"] == "rahul")
    changed = post(c, 3, id=original["id"], **leave("rahul", status="cancelled"))
    assert {d["person"] for d in block(changed, "river-CS")["assigned"]} == {"priya", "rahul"}
    assert changed["metrics"]["covered"] == 811
    new = post(c, 4, "generate", confirm=True)
    assert block(new, "river-CS")["assigned"][0]["person"] == "priya"


def test_busy_and_manual_overlap(client):
    c = client
    c.get(JAN)
    post(c, 1, **leave("priya", kind="Unavailable", start="11:00", finish="15:00"))
    d = post(c, 2, **leave("rahul"))
    for sid in ["river-CS", "river-ACC"]:
        assert not block(d, sid)["suggestions"]
        post(c, 3, code=422, **duty(sid))
    post(c, 3, code=422, **duty("river-ACC", "aman"))
    post(c, 3, "reset", confirm=True)
    d = post(c, 4, **duty("river-CS"))
    post(c, 5, code=422, **duty("luma-NDR"))
    assert not any(s["person"] == "priya" for s in block(d, "luma-NDR")["suggestions"])
    assert c.get(JAN).json()["revision"] == 5
    post(c, 5, **duty("indigo-ACC"))
    d = post(c, 6, **leave("priya"))
    assert {b["brand"] for b in d["blocks"] if b["blocking"]} == {"river", "indigo"}


def test_sufficient_then_short_and_minimum(client):
    c = client
    d = c.get(JAN).json()
    original = block(d, "river-ACC")
    assert not block(post(c, 1, **leave("aman")), "grove-CS")["missing"]
    short = block(post(c, 2, **leave("neha")), "grove-CS")
    assert short["missing"] == 1 and not short["suggestions"]
    row = dict(day="2027-01-12", service="grove-CS", open=True, minimum=3)
    higher = post(c, 3, table="rules", data=row)
    assert block(higher, "grove-CS", row["day"])["missing"] == 1
    lower = post(
        c, 4, table="rules", id=higher["records"]["rules"][0]["id"], data=dict(row, minimum=2)
    )
    assert not block(lower, "grove-CS", row["day"])["missing"]
    assert block(lower, "river-ACC") == original


def test_pending_warning_and_leap(client):
    c = client
    c.get(JAN)
    d = post(c, 1, **leave("rahul", status="pending"))
    assert d["metrics"]["warnings"] == 2 and example(d) == 4
    post(c, 2, "finalise")
    feb = "/api/rosters/2028-02"
    assert not c.get(feb).json()["roster"]
    post(c, 3, **leave("rahul", "2028-01-31", until="2028-02-01"))
    d = post(c, 4, "generate", url=feb)
    assert len(d["dates"]) == 29
    assert block(d, "river-CS", "2028-02-01")["assigned"][0]["person"] == "priya"
    assert c.get(feb).json()["blocks"] == d["blocks"]


def test_invalid_dates_and_duplicate_eligibility(client):
    c = client
    d = c.get(JAN).json()
    post(c, 1, code=422, **leave("rahul", until="2026-12-31"))
    post(c, 1, code=422, **leave("rahul", start="20:00", finish="05:00"))
    a = next(a.copy() for a in d["records"]["allocations"] if a["person"] == "rahul")
    rid = a.pop("id")
    post(c, 1, code=422, table="allocations", data=a)
    post(c, 1, "remove", 422, table="allocations", id=rid)
    post(c, 1, code=409, table="holidays", data=dict(day="2027-01-26", name="Duplicate"))
    assert c.get(JAN).json()["revision"] == 1


def test_regressions_finalised_swap_validation_and_headers(client):
    c = client
    d = c.get(JAN).json()
    # Security headers exist on API responses.
    health = c.get("/api/health")
    assert health.headers["x-content-type-options"] == "nosniff"
    assert health.headers["x-frame-options"] == "DENY"
    # Cross-origin POST is rejected.
    blocked = c.post(
        JAN,
        json=dict(op="validate", revision=1),
        headers={"Origin": "https://evil.example"},
    )
    assert blocked.status_code == 403
    # Read-only validate does not reject or bump revision.
    assert post(c, 999, "validate")["revision"] == 1
    # Finalised month stays Finalised on cancelled or Sunday-off pending leave.
    assert post(c, 1, "finalise")["roster"]["status"] == "Finalised"
    r_cancelled = post(c, 2, **leave("rahul", status="cancelled"))
    assert r_cancelled["roster"]["status"] == "Finalised"
    r_sunday_pending = post(c, 3, **leave("rahul", day="2027-01-10", status="pending"))
    assert r_sunday_pending["roster"]["status"] == "Finalised"
    # Swapping Rahul -> Priya on River CS deletes Rahul's auto row instead of blacklisting him.
    rahul_duty = next(a for a in block(d, "river-CS")["assigned"] if a["person"] == "rahul")
    swapped = post(
        c,
        4,
        id=rahul_duty["id"],
        table="duties",
        data=dict(person="priya", service="river-CS", day=DAY),
    )
    priya_duty = next(a for a in block(swapped, "river-CS")["assigned"] if a["person"] == "priya")
    post(c, 5, "remove", table="duties", id=priya_duty["id"])
    regen = post(c, 6, "generate", confirm=True)
    assert [a["person"] for a in block(regen, "river-CS")["assigned"]] == ["rahul"]
    # Input hygiene: duplicate/conflicting off days, duplicate pod lead, inactive allocation, overlapping approved leave.
    post(
        c,
        7,
        code=422,
        id="rahul",
        table="people",
        data=dict(
            name="Rahul Mehta",
            active=True,
            pod="0",
            off=[6, 6],
            preferred=[],
            start="09:00",
            finish="18:00",
        ),
    )
    post(
        c,
        7,
        code=422,
        id="rahul",
        table="people",
        data=dict(
            name="Rahul Mehta",
            active=True,
            pod="0",
            off=[6],
            preferred=[6],
            start="09:00",
            finish="18:00",
        ),
    )
    post(c, 7, code=422, table="leads", data=dict(pod="0", person="rahul"))
    post(
        c,
        7,
        id="om",
        table="people",
        data=dict(
            name="Om Malhotra",
            active=False,
            pod="3",
            off=[6],
            preferred=[],
            start="09:00",
            finish="18:00",
        ),
    )
    post(
        c,
        8,
        code=422,
        table="allocations",
        data=dict(
            person="om",
            service="river-CS",
            role="Backup",
            since="2027-01-01",
            until="2027-01-31",
        ),
    )
    post(c, 8, **leave("rahul", day="2027-01-12", kind="Leave"))
    post(c, 9, code=422, **leave("rahul", day="2027-01-12", kind="Comp-off"))
    # Deactivating a brand does not leave non-blocking dead auto rows in Coverage.
    deactivated = post(
        c,
        9,
        id="river",
        table="brands",
        data=dict(name="River", active=False, days=[0, 1, 2, 3, 4, 5], holidays=False),
    )
    assert not any(b["brand"] == "river" for b in deactivated["blocks"])


def test_workspace_ttl_pruning(client):
    from time import time

    from api import db as database

    client.get(JAN)
    old_id = "expired-demo-space"
    with database.engine.begin() as conn:
        conn.execute(database.spaces.insert().values(id=old_id, revision=1))
        conn.execute(
            database.session_activity.insert().values(
                space=old_id, last_seen=int(time()) - database.SESSION_TTL_SECONDS - 10
            )
        )
        database.prune_spaces(conn)
        assert (
            conn.scalar(database.spaces.select().where(database.spaces.c.id == old_id)) is None
        )


def test_live_clock_and_india_holiday_sync(client):
    c = client
    clk = c.get("/api/clock")
    assert clk.status_code == 200 and clk.json()["timezone"] == "Asia/Kolkata"
    assert len(clk.json()["today"]) == 10
    mh = c.get("/api/holidays/india?year=2027&state=MH")
    assert mh.status_code == 200 and mh.json()["count"] == 23
    assert any(h["day"] == "2027-10-29" and "Diwali" in h["name"] for h in mh.json()["holidays"])
    assert c.get("/api/holidays/india?year=2027&state=ZZ").status_code == 422
    c.get(JAN)
    # Preview does not persist.
    preview = post(c, 1, "sync_holidays", preview=True, year=2027, state="")
    assert len(preview["records"]["holidays"]) == 18
    assert len(c.get(JAN).json()["records"]["holidays"]) == 1
    # Confirm persists all 18 nationwide holidays without duplicating Republic Day.
    saved = post(c, 1, "sync_holidays", year=2027, state="")
    assert len(saved["records"]["holidays"]) == 18
    # Re-running is idempotent.
    again = post(c, 2, "sync_holidays", year=2027, state="")
    assert len(again["records"]["holidays"]) == 18


def test_view_mode_blocks_all_changes(visitor):
    c = visitor
    original = c.get(JAN).json()
    assert c.get(JAN + "/history").status_code == 401
    assert post(c, 1, "validate")["metrics"] == original["metrics"]
    for change in (
        leave("rahul"), dict(op="remove", table="holidays", id="jan26"),
        dict(op="sync_holidays", year=2027), dict(op="generate"),
        dict(op="finalise"), dict(op="reset"),
    ):
        for preview in (True, False):
            post(c, 1, code=401, preview=preview, confirm=True, **change)
    assert c.get(JAN).json() == original
    assert c.get(JAN + "/history").status_code == 401
    assert c.get("/api/audit").status_code == 401
    sign_in(c)
    post(c, 1, **leave("rahul"))
    other = TestClient(main.app)
    other.get(JAN)
    other.cookies.set("rf_manager", c.cookies["rf_manager"])
    post(other, 1, code=401, **leave("rahul"))
    assert c.post("/api/auth/logout").status_code == 200
    post(c, 2, code=401, **leave("aman"))
    assert c.get(JAN).json() == original
    assert post(c, 1, "validate") == original
    assert c.get(JAN + "/history").status_code == 401
    assert not c.get("/api/auth/me").json()["allowPublicRegister"]
    assert c.post("/api/auth/register", json={
        "name": "Another", "email": "another@example.com", "password": "test-only-example"
    }).status_code == 403


def test_guest_data_and_cookie_isolation(client):
    c = client
    post(c, 1, table="brands", data=dict(name="Private client", active=True,
                                          days=[0], holidays=False))
    assert "Private client" in c.get(JAN).text
    other = TestClient(main.app)
    sign_in(other)
    assert "Private client" not in other.get(JAN).text
    assert other.get(JAN + "/history").json() == []
    assert "Private client" not in other.get("/api/audit").text
    token = c.cookies["rf_manager"]
    c.post("/api/auth/logout")
    c.cookies.set("rf_manager", token)
    assert "Private client" not in c.get(JAN).text
    assert "Private client" not in c.post(JAN, json=dict(op="validate", revision=2)).text
    post(c, 2, code=401, **leave("aman"))


def test_private_files_and_validation_errors(visitor):
    for path in ["/.env", "/roster.db", "/.git/config", "/api/main.py", "/web/package.json",
                 "/release/RosterFlow-source.zip", "/docs", "/openapi.json", "/redoc"]:
        assert visitor.get(path).status_code == 404
    response = visitor.post("/api/auth/register", json={"password": "sensitive"})
    assert response.status_code == 422 and "sensitive" not in response.text
    assert visitor.post(JAN, headers={"origin": "http://localhost:9876"},
                        json=dict(op="validate", revision=1)).status_code == 403


def test_configured_manager_and_closed_registration(visitor, monkeypatch):
    from secrets import token_urlsafe

    password = token_urlsafe(20)
    monkeypatch.setattr(main, "OPS_DEMO_PASSWORD", password)
    monkeypatch.setattr(main, "ALLOW_PUBLIC_REGISTER", False)
    c = visitor
    assert c.get("/api/auth/me").json()["allowPublicRegister"] is False
    assert c.get(JAN).status_code == 200
    assert c.post("/api/auth/register", json=dict(
        name="Guest", email="guest@example.com", password=password
    )).status_code == 403
    monkeypatch.setattr(main, "REQUIRE_LOGIN", True)
    assert c.get(JAN).status_code == 401
    login = c.post("/api/auth/login", json=dict(
        email="manager@rosterflow.local", password=password
    ))
    assert login.json()["signedIn"]
    post(c, 1, **leave("rahul"))


def test_team_manager_auth_and_audit(visitor, monkeypatch):
    from secrets import token_urlsafe

    pw = token_urlsafe(16)
    c = visitor
    c.get(JAN)
    me0 = c.get("/api/auth/me").json()
    assert me0["signedIn"] is False and me0["lastUpdate"] is None
    # No seeded demo accounts exist; bad login rejected with 401.
    assert (
        c.post(
            "/api/auth/login",
            json={"email": "rohan@rosterflow.local", "password": "wrong"},
        ).status_code
        == 401
    )
    assert (
        c.post(
            "/api/auth/login",
            json={"email": "ananya@rosterflow.local", "password": "Roster@2027"},
        ).status_code
        == 401
    )
    # Register new Operations Manager, reject duplicate email.
    reg = c.post(
        "/api/auth/register",
        json={
            "name": "Priya Ops",
            "email": "priya.ops@rosterflow.local",
            "role": "Senior Ops Manager",
            "password": pw,
        },
    )
    assert reg.status_code == 200
    assert reg.json()["user"]["role"] == "Operations Manager"
    assert "password_hash" not in reg.text
    assert (
        c.post(
            "/api/auth/register",
            json={
                "name": "Priya Dup",
                "email": "priya.ops@rosterflow.local",
                "role": "Operations Manager",
                "password": pw,
            },
        ).status_code
        == 409
    )
    # Sign out, sign back in with the created Operations Manager account.
    assert c.post("/api/auth/logout").status_code == 200
    login = c.post(
        "/api/auth/login",
        json={"email": "priya.ops@rosterflow.local", "password": pw},
    )
    assert login.status_code == 200
    assert login.json()["user"]["name"] == "Priya Ops"
    assert login.json()["user"]["role"] == "Operations Manager"
    assert "password_hash" not in login.text
    # Preview does not write an audit entry; real save attributes Priya Ops.
    post(c, 1, preview=True, **leave("rahul"))
    assert c.get("/api/audit").json()["lastUpdate"] is None
    post(c, 1, **leave("rahul"))
    audit = c.get("/api/audit").json()
    assert audit["lastUpdate"]["actor_name"] == "Priya Ops"
    assert audit["lastUpdate"]["actor_email"] == "priya.ops@rosterflow.local"
    assert audit["lastUpdate"]["revision"] == 2
    assert len(audit["logins"]) == 3
    # Logout clears manager session and logs logout event.
    out = c.post("/api/auth/logout")
    assert out.status_code == 200 and out.json()["signedIn"] is False
    assert c.get("/api/audit").status_code == 401
    assert set(out.json()["lastUpdate"]) == {"created_at"}
    post(c, 2, code=401, **leave("aman"))
    # When REQUIRE_LOGIN=1, unsigned saves return 401.
    monkeypatch.setattr(main, "REQUIRE_LOGIN", True)
    post(c, 2, code=401, **leave("aman"))


def test_security_hardening_auth_csrf_expiry_capacity_and_headers(visitor, monkeypatch):
    from secrets import token_urlsafe
    from time import time

    from api import auth
    from api import db as database

    c = visitor
    test_pw = token_urlsafe(16)
    # 1. Versioned scrypt hash and legacy 3-part hash compatibility.
    v4_hash = auth.hash_password(test_pw)
    assert v4_hash.count("$") == 5 and v4_hash.startswith("scrypt$16384$8$1$")
    assert auth.verify_password(test_pw, v4_hash)
    assert not auth.verify_password("wrong", v4_hash)
    _, _, _, _, salt, digest_hex = v4_hash.split("$")
    assert auth.verify_password(test_pw, f"scrypt${salt}${digest_hex}")
    assert not auth.verify_password(test_pw, "scrypt$999999999$8$1$aa$bb")

    # 2. Protected mode blocks unauthenticated reads/history/audit/previews and hides lastUpdate.
    monkeypatch.setattr(main, "REQUIRE_LOGIN", True)
    monkeypatch.setattr(main, "ALLOW_PUBLIC_REGISTER", False)
    monkeypatch.delenv("OPS_DEMO_PASSWORD", raising=False)
    assert c.get(JAN).status_code == 401
    me = c.get("/api/auth/me")
    assert me.status_code == 200 and me.json()["signedIn"] is False
    assert me.json()["lastUpdate"] is None
    assert me.json()["allowPublicRegister"] is False
    # No demo accounts seeded with hardcoded default when REQUIRE_LOGIN=1 and env unset.
    assert (
        c.post(
            "/api/auth/login",
            json={"email": "rohan@rosterflow.local", "password": "Roster@2027"},
        ).status_code
        == 401
    )
    assert c.get(JAN).status_code == 401
    assert c.get("/api/audit").status_code == 401
    assert c.get(JAN + "/history").status_code == 401
    assert c.post(JAN, json=dict(op="validate", revision=1)).status_code == 401
    assert c.post(JAN, json=dict(op="generate", revision=1, preview=True)).status_code == 401
    # Unauthenticated self-registration blocked when REQUIRE_LOGIN=1 & ALLOW_PUBLIC_REGISTER=0.
    assert (
        c.post(
            "/api/auth/register",
            json={
                "name": "Intruder",
                "email": "intruder@example.com",
                "role": "Senior Ops Manager",
                "password": test_pw,
            },
        ).status_code
        == 403
    )

    # 3. With ALLOW_PUBLIC_REGISTER=1, self-registration enforces 12-char passwords & server role.
    monkeypatch.setattr(main, "ALLOW_PUBLIC_REGISTER", True)
    assert (
        c.post(
            "/api/auth/register",
            json={
                "name": "Short Pass",
                "email": "short@example.com",
                "password": "short",
            },
        ).status_code
        == 422
    )
    reg = c.post(
        "/api/auth/register",
        json={
            "name": "New Manager",
            "email": "new@example.com",
            "role": "Senior Ops Manager",
            "password": test_pw,
        },
    )
    assert reg.status_code == 200 and reg.json()["user"]["role"] == "Operations Manager"
    # Generic 409 message avoids email enumeration wording.
    dup = c.post(
        "/api/auth/register",
        json={
            "name": "Dup",
            "email": "new@example.com",
            "password": test_pw,
        },
    )
    assert dup.status_code == 409 and "already exists" not in dup.json()["detail"].lower()

    # 4. Signed-in user can read roster, history, audit; HSTS + strict CSP emitted on HTTPS.
    assert c.get(JAN).status_code == 200
    assert c.get("/api/audit").status_code == 200
    assert c.get(JAN + "/history").status_code == 200
    monkeypatch.setenv("SECURE_COOKIE", "1")
    h = c.get("/api/health")
    assert "strict-transport-security" in h.headers
    assert "default-src 'self'" in h.headers["content-security-policy"]
    assert "form-action 'self'" in h.headers["content-security-policy"]

    # 5. CSRF: X-Forwarded-Host spoofing, port mismatch, and Sec-Fetch-Site: cross-site blocked.
    monkeypatch.setattr(main, "TRUST_PROXY_HEADERS", False)
    monkeypatch.setattr(main, "ALLOWED_ORIGINS", frozenset())
    assert (
        c.post(
            JAN,
            json=dict(op="validate", revision=1),
            headers={"Origin": "https://evil.example", "X-Forwarded-Host": "evil.example"},
        ).status_code
        == 403
    )
    assert (
        c.post(
            JAN,
            json=dict(op="validate", revision=1),
            headers={"Origin": "http://testserver:9999"},
        ).status_code
        == 403
    )
    assert (
        c.post(
            JAN,
            json=dict(op="validate", revision=1),
            headers={"Sec-Fetch-Site": "cross-site"},
        ).status_code
        == 403
    )

    # 6. Server-side expired manager session is rejected and purged.
    with database.engine.begin() as conn:
        conn.execute(
            auth.manager_sessions.update().values(expires_at=int(time()) - 10)
        )
    assert c.get(JAN).status_code == 401
    with database.engine.connect() as conn:
        assert conn.execute(auth.manager_sessions.select()).all() == []

    # 7. Hard workspace cap returns 429 instead of exceeding MAX_SPACES with active spaces.
    monkeypatch.setattr(main, "REQUIRE_LOGIN", False)
    monkeypatch.setattr(database, "MAX_SPACES", 1)
    other = TestClient(main.app)
    assert other.get(JAN).status_code == 429

    # 8. Login rate limit blocks brute-force bursts with 429.
    main.LIMITER._hits.clear()
    statuses = [
        c.post(
            "/api/auth/login",
            json={"email": "new@example.com", "password": "wrong-password-1"},
        ).status_code
        for _ in range(11)
    ]
    assert statuses[-1] == 429 and statuses[0] == 401

    # 9. Audit log stays bounded at MAX_AUDIT_ROWS.
    monkeypatch.setattr(auth, "MAX_AUDIT_ROWS", 5)
    with database.engine.begin() as conn:
        space_id = main.digest(c.cookies["rf_session"])
        for i in range(10):
            auth.log_event(conn, space_id, "update", "Bot", "bot@local", "save", detail=f"ev-{i}")
        count = len(
            conn.execute(
                auth.audit_log.select().where(auth.audit_log.c.space == space_id)
            ).all()
        )
        assert count == 5

    # 10. Explicit ALLOWED_ORIGINS allowlist enforces exact origin match.
    monkeypatch.setattr(main, "ALLOWED_ORIGINS", frozenset({"https://app.rosterflow.example"}))
    assert (
        c.post(
            JAN,
            json=dict(op="validate", revision=1),
            headers={"Origin": "https://evil.example"},
        ).status_code
        == 403
    )
    assert (
        c.post(
            JAN,
            json=dict(op="validate", revision=1),
            headers={"Origin": "http://app.rosterflow.example"},
        ).status_code
        == 403
    )
    monkeypatch.setattr(main, "ALLOWED_ORIGINS", frozenset())
    assert ValueError not in main.app.exception_handlers
