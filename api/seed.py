"""Idempotent fixture, also used when a new reviewer first visits."""

from copy import deepcopy
from functools import lru_cache
from time import perf_counter

from api.db import Store, engine, spaces, uid
from api.domain import metrics, validate
from api.solver import generate

MONTH = "2027-01"


def fixture():
    names = [
        "Rahul Mehta",
        "Ananya Das",
        "Kabir Sethi",
        "Meera Shah",
        "Arjun Verma",
        "Isha Nair",
        "Dev Joshi",
        "Tara Jain",
        "Nikhil Batra",
        "Sneha Iyer",
        "Karan Gill",
        "Aditi Rao",
        "Varun Bose",
        "Naina Roy",
        "Rohit Khanna",
        "Simran Kaur",
        "Aman Singh",
        "Neha Kapoor",
        "Riya Gupta",
        "Aditya Rao",
        "Kavya Reddy",
        "Farah Ali",
        "Yash Menon",
        "Maya Kulkarni",
        "Vivek Patil",
        "Sana Khan",
        "Ishaan Sen",
        "Diya Shah",
        "Priya Sharma",
        "Om Malhotra",
    ]
    clients = [
        "River",
        "Luma",
        "Cedar",
        "Indigo Lane",
        "Fable",
        "Nectar",
        "Alto",
        "Juniper",
        "Poppy",
        "Mango Bay",
        "Vela",
        "Cove",
        "Thread & Co",
        "Olive",
        "Dune",
        "Bloom",
        "Grove",
        "Terra",
        "Northstar",
        "Mosaic",
    ]
    pods = [
        dict(id=str(i), name=name, active=True)
        for i, name in enumerate(["Atlas", "Horizon", "Orion", "Summit"])
    ]
    people = []
    for i, name in enumerate(names):
        pid = name.split()[0].lower()
        people.append(
            dict(
                id=pid,
                name=name,
                pod=str(sum(i >= n for n in (8, 16, 23))),
                active=True,
                start="09:00",
                finish="18:00",
                off=[{16: 1, 17: 3, 18: 6, 19: 2, 20: 4, 21: 6}.get(i, 6)],
                preferred=[2] if i == 4 else [],
            )
        )
    leads = [
        dict(id=str(i), pod=str(i), person=people[n]["id"]) for i, n in enumerate([1, 8, 17, 23])
    ]
    brands = [
        dict(
            id=name.lower().split()[0],
            name=name,
            active=True,
            days=list(range(7 if i in (16, 17) else 6)),
            holidays=i == 16,
        )
        for i, name in enumerate(clients)
    ]
    processes = [
        dict(id=id, name=id, description=desc, active=True)
        for id, desc in [
            ("CS", "Customer support"),
            ("ACC", "Abandoned cart conversions"),
            ("NDR", "Non-delivery reports"),
            ("Retention", "Customer retention"),
        ]
    ]
    services = []
    allocations = []

    def add(
        i,
        process,
        staff,
        afternoon=False,
        backups=(),
        minimum=1,
        target=1,
        custom=False,
        weekday=None,
    ):
        brand = brands[i]["id"]
        sid = brand + "-" + process
        services.append(
            dict(
                id=sid,
                brand=brand,
                process=process,
                active=True,
                inherit=not custom,
                days=list(range(5 if custom else 6)),
                holidays=False,
                start="14:00" if afternoon else "09:00",
                finish="18:00" if afternoon else "13:00",
                minimum=minimum,
                target=target,
                weekday=weekday or {},
            )
        )
        for n in [*staff, *backups]:
            allocations.append(
                dict(
                    id=sid + str(n),
                    service=sid,
                    person=people[n]["id"],
                    role="Regular" if n in staff else "Backup",
                    since="2000-01-01",
                    until="2099-12-31",
                )
            )

    for i in range(16):
        add(i, ["CS", "NDR", "Retention", "CS"][i % 4], [i], backups=[28 if i < 8 else 29])
        if i % 3 == 0:
            add(i, "ACC", [i], True, [28 if i < 8 else 29], custom=i == 3)
    add(16, "CS", [16, 17, 18], minimum=2, target=3)
    add(17, "CS", [19, 20, 21], weekday={"0": 2})
    add(17, "NDR", [20, 21], True, custom=True)
    for i, start in [(18, 22), (19, 25)]:
        add(i, "CS", [start], backups=[29])
        add(i, "NDR", [start + 1], backups=[29])
        add(i, "Retention", [start + 2], True, [29])

    def leave(i, day, kind, status="approved", start="00:00", finish="23:59"):
        return dict(
            id=str(i),
            person=people[i]["id"],
            kind=kind,
            status=status,
            since=day,
            until=day,
            start=start,
            finish=finish,
        )

    availability = [
        leave(1, "2027-01-14", "Leave"),
        leave(3, "2027-01-14", "Comp-off", start="14:00"),
        leave(9, "2027-01-21", "Leave", "pending"),
        leave(24, "2027-01-23", "Comp-off"),
    ]
    holidays = [dict(id="jan26", name="Republic Day", day="2027-01-26")]
    return dict(
        pods=pods,
        people=people,
        leads=leads,
        brands=brands,
        processes=processes,
        services=services,
        allocations=allocations,
        availability=availability,
        holidays=holidays,
        rules=[],
        duties=[],
        rosters=[],
    )


@lru_cache(maxsize=1)
def _solved_seed():
    # Solve the deterministic demo fixture once per process to avoid CP-SAT CPU spikes per visitor.
    data = fixture()
    status, duties = generate(data, MONTH)
    return data, status, duties


def sample_data():
    """Build a guest view without reading any saved workspace records."""
    fixture_data, status, duties = _solved_seed()
    data = deepcopy(fixture_data)
    data["rosters"] = [dict(id=MONTH, status="Draft", solver=status)]
    data["duties"] = [dict(d, id=f"sample-{i}") for i, d in enumerate(duties)]
    return data


def seed(store):
    if store.read("pods"):
        return
    data, status, duties = _solved_seed()
    data = deepcopy(data)
    for table, rows in data.items():
        store.insert(table, *rows)
    store.insert("rosters", dict(id=MONTH, status="Draft", solver=status))
    store.insert("duties", *[dict(d, id=uid()) for d in duties])


if __name__ == "__main__":
    with engine.begin() as conn:
        s = Store(conn, "sample")
        if s.revision() is None:
            conn.execute(spaces.insert().values(id=s.space, revision=1))
        t = perf_counter()
        seed(s)
        data = s.load()
        print(
            len(data["people"]),
            "people,",
            len(data["duties"]),
            "duties",
            metrics(validate(data, MONTH)),
            round(perf_counter() - t, 3),
            "seconds",
        )
