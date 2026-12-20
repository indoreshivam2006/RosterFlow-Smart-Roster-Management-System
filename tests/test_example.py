from api.domain import metrics, validate
from api.seed import MONTH, fixture
from api.solver import generate

DAY = "2027-01-11"


def small():
    data = fixture()
    data["services"] = [s for s in data["services"] if s["brand"] in ("river", "grove")]
    data["people"] = [
        p for p in data["people"] if p["id"] in ("rahul", "priya", "aman", "neha", "riya")
    ]
    data["availability"] = []
    data["duties"] = [dict(d, id=str(i)) for i, d in enumerate(generate(data, MONTH)[1])]
    return data


def example(data):
    return [b for b in validate(data, MONTH) if b["day"] == DAY]


def test_four_steps():
    data = small()
    assert metrics(example(data))["covered"] == 4
    data["availability"].append(
        dict(
            person="rahul",
            kind="Leave",
            status="approved",
            since=DAY,
            until=DAY,
            start="00:00",
            finish="23:59",
        )
    )
    assert metrics(example(data))["covered"] == 2
    for i, b in enumerate([b for b in example(data) if b["missing"]]):
        assert [s["person"] for s in b["suggestions"]] == ["priya"]
        data["duties"].append(
            dict(
                id="new" + str(i),
                month=MONTH,
                day=DAY,
                service=b["service"],
                person="priya",
                source="manual",
                start=b["start"],
                finish=b["finish"],
            )
        )
        assert metrics(example(data))["covered"] == 3 + i
