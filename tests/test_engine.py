from api.domain import expand, index, metrics, overlaps, restrictions, validate
from api.seed import MONTH, fixture
from api.solver import generate

DAY = "2027-01-11"


def test_asha_ben_scarcity():
    data = fixture()
    data["services"] = [
        dict(s, start="09:00", finish="13:00") for s in data["services"] if s["brand"] == "river"
    ]
    data["people"] = [dict(data["people"][0], id=pid) for pid in ("asha", "ben")]
    data["allocations"] = [
        dict(person=pid, service=sid, since=DAY, until=DAY, role="Regular")
        for pid, sid in [("asha", "river-CS"), ("asha", "river-ACC"), ("ben", "river-CS")]
    ]
    status, duties = generate(data, MONTH)
    assert status == "OPTIMAL"
    assert {(d["service"], d["person"]) for d in duties} == {
        ("river-CS", "ben"),
        ("river-ACC", "asha"),
    }
    assert metrics(validate(data, MONTH))["missing"] > 0


def test_calendars_override_and_zero():
    data = fixture()
    sun = "2027-01-10"
    holiday = "2027-01-26"

    def opened(day):
        return {b["service"] for b in expand(data, MONTH) if b["open"] and b["day"] == day}

    assert opened(sun) == {"grove-CS", "terra-CS"}
    assert opened(holiday) == {"grove-CS"}
    assert "indigo-CS" in opened("2027-01-09") and "indigo-ACC" not in opened("2027-01-09")
    data["holidays"].append(dict(day=sun, name="Sunday holiday"))
    assert opened(sun) == {"grove-CS"}
    data["rules"] = [dict(day=sun, service="grove-CS", open=False, minimum=2)]
    assert not opened(sun)
    assert metrics([b for b in validate(data, MONTH) if b["day"] == sun])["required"] == 0
    data["rules"].append(dict(day=sun, service="river-CS", open=True, minimum=0))
    assert opened(sun) == {"river-CS"}
    assert all(not b["minimum"] for b in validate(data, MONTH) if b["day"] == sun)


def test_expiry_fixed_partial_preference():
    data = fixture()
    people = index(data["people"])

    def get(sid="river-CS"):
        return next(b for b in expand(data, MONTH) if b["day"] == DAY and b["service"] == sid)

    p = people["rahul"]
    p["preferred"] = [0]
    assert restrictions(data, get(), p) == ("", ["Preferred day off"])
    p["off"] = [0]
    assert restrictions(data, get(), p)[0] == "Weekly off"
    p["off"] = [6]
    data["availability"].append(
        dict(
            person="rahul",
            kind="Comp-off",
            status="approved",
            since=DAY,
            until=DAY,
            start="09:00",
            finish="14:00",
        )
    )
    assert restrictions(data, get(), p)[0] == "Approved comp-off"
    assert not restrictions(data, get("river-ACC"), p)[0]
    for a in data["allocations"]:
        if a["person"] == "rahul":
            a["until"] = "2027-01-10"
        if a["person"] == "priya":
            a["since"] = "2027-01-12"
    assert not get()["roles"]
    assert restrictions(data, get(), p)[0] == "No current eligibility"
    assert not overlaps(dict(start="09:00", finish="14:00"), get("river-ACC"))


def test_validation_does_not_trust_overlaps_or_bad_locks():
    data = fixture()
    index(data["services"])["river-ACC"]["start"] = "12:00"
    for b in expand(data, MONTH):
        if b["day"] == DAY and b["brand"] == "river":
            data["duties"].append(
                dict(
                    id=b["service"],
                    month=MONTH,
                    service=b["service"],
                    day=DAY,
                    person="rahul",
                    source="manual",
                    start=b["start"],
                    finish=b["finish"],
                )
            )
    river = [b for b in validate(data, MONTH) if b["day"] == DAY and b["brand"] == "river"]
    assert len(river) == 2 and all(b["missing"] and b["invalid"][0]["blocking"] for b in river)


def test_seed_cross_brand():
    data = fixture()
    status, duties = generate(data, MONTH)
    chosen = [d for d in duties if d["person"] == "priya" and d["day"] == "2027-01-14"]
    assert status == "OPTIMAL" and {d["service"] for d in chosen} == {"luma-NDR", "indigo-ACC"}
    assert not overlaps(*chosen)


def test_terra_workload_fairness():
    from collections import Counter

    data = fixture()
    status, duties = generate(data, MONTH)
    assert status == "OPTIMAL"
    load = Counter(d["person"] for d in duties)
    terra_loads = [load[pid] for pid in ("aditya", "kavya", "farah")]
    assert min(terra_loads) > 0 and max(terra_loads) - min(terra_loads) <= 1
