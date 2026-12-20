"""Pure calendar expansion and validation. No solver, SQL or HTTP dependencies."""

import calendar
from collections import Counter, defaultdict
from datetime import date


def dates(month):
    y, m = map(int, month.split("-"))
    return [date(y, m, d).isoformat() for d in range(1, calendar.monthrange(y, m)[1] + 1)]


def overlaps(a, b):
    return a["start"] < b["finish"] and b["start"] < a["finish"]


def during(row, day):
    return row["since"] <= day <= row["until"]


def index(rows):
    return {r["id"]: r for r in rows}


def expand(data, month):
    """One row per calendar day and service, including zero-demand rows."""
    brands, processes = index(data["brands"]), index(data["processes"])
    holidays = {h["day"]: h["name"] for h in data["holidays"]}
    overrides = {(r["service"], r["day"]): r for r in data["rules"]}
    allocated = defaultdict(list)
    for row in data["allocations"]:
        allocated[row["service"]].append(row)
    for day in dates(month):
        wd = date.fromisoformat(day).weekday()
        for service in data["services"]:
            sid = service["id"]
            brand = brands[service["brand"]]
            rules = brand if service["inherit"] else service
            override = overrides.get((sid, day))
            active = (
                service["active"] and brand["active"] and processes[service["process"]]["active"]
            )
            opened = active and (
                override["open"]
                if override
                else wd in rules["days"] and (day not in holidays or rules["holidays"])
            )
            minimum = (
                override["minimum"]
                if override
                else service["weekday"].get(str(wd), service["minimum"])
            )
            yield dict(
                day=day,
                service=sid,
                brand=brand["id"],
                process=service["process"],
                start=service["start"],
                finish=service["finish"],
                holiday=holidays.get(day, ""),
                open=opened,
                minimum=minimum if opened else 0,
                target=max(minimum, service["target"]) if opened and minimum else 0,
                roles={a["person"]: a["role"] for a in allocated[sid] if during(a, day)},
                active=active,
            )


def restrictions(data, block, person):
    """Return a hard exclusion and any soft concerns for a complete service interval."""
    day = block["day"]
    wd = date.fromisoformat(day).weekday()
    if not block["open"]:
        return "Service closed", []
    if not person["active"]:
        return "Inactive employee", []
    if person["id"] not in block["roles"]:
        return "No current eligibility", []
    if wd in person["off"]:
        return "Weekly off", []
    if person["start"] > block["start"] or person["finish"] < block["finish"]:
        return "Outside working hours", []
    notes = ["Preferred day off"] if wd in person["preferred"] else []
    for a in data["availability"]:
        if a["person"] == person["id"] and during(a, day) and overlaps(a, block):
            if a["status"] == "approved":
                return (
                    "Unavailable" if a["kind"] == "Unavailable" else "Approved " + a["kind"].lower()
                ), []
            if a["status"] == "pending":
                notes.append("Pending " + a["kind"].lower())
    return "", notes


def key(row):
    return row["day"], row["service"]


def validate(data, month):
    employees = index(data["people"])
    blocks = {key(b): b for b in expand(data, month)}
    all_duties = [d for d in data["duties"] if d["month"] == month]
    duties = [d for d in all_duties if d["source"] != "removed"]
    removed = [d for d in all_duties if d["source"] == "removed"]
    work = defaultdict(list)
    for b in blocks.values():
        b.update(assigned=[], invalid=[], warnings=[], suggestions=[], excluded=[], removed=[])
    for d in removed:
        if key(d) in blocks:
            blocks[key(d)]["removed"].append(d)
    # First check each duty alone. A cancelled absence may revive an automatic duty.
    occupied = defaultdict(list)
    for d in duties:
        b = blocks[key(d)]
        person = employees[d["person"]]
        reason, notes = restrictions(data, b, person)
        if (d["start"], d["finish"]) != (b["start"], b["finish"]):
            reason = "Service time changed"
        if reason:
            if d["source"] == "manual":
                occupied[d["day"], d["person"]].append(d)
            b["invalid"].append(dict(d, reason=reason, blocking=d["source"] == "manual"))
        else:
            work[d["day"], d["person"]].append((d, notes))
    load = Counter()
    for pair, shifts in work.items():
        for d, notes in shifts:
            b = blocks[key(d)]
            others = [o for o, _ in shifts if o["id"] != d["id"] and overlaps(o, d)]
            # A restored automatic duty cannot displace a manager-confirmed shift.
            if others and (d["source"] != "manual" or any(o["source"] == "manual" for o in others)):
                b["invalid"].append(dict(d, reason="Overlapping duties", blocking=True))
                occupied[pair].append(d)
                continue
            if any(a["person"] == d["person"] for a in b["assigned"]):
                continue
            b["assigned"].append(d)
            occupied[pair].append(d)
            load[d["person"]] += 1
            for note in notes:
                b["warnings"].append(dict(person=d["person"], reason=note))
    for b in blocks.values():
        count = len(b["assigned"])
        b["covered"] = min(b["minimum"], count)
        b["missing"] = b["minimum"] - b["covered"]
        b["blocking"] = bool(b["missing"] or any(i["blocking"] for i in b["invalid"]))
        for pid, role in b["roles"].items():
            if not b["open"] or any(a["person"] == pid for a in b["assigned"]):
                continue
            reason, notes = restrictions(data, b, employees[pid])
            if not reason and any(
                key(d) != key(b) and overlaps(d, b) for d in occupied[b["day"], pid]
            ):
                reason = "Already working during this interval"
            if reason:
                b["excluded"].append(dict(person=pid, reason=reason))
            else:
                b["suggestions"].append(dict(person=pid, role=role, load=load[pid], notes=notes))
        b["suggestions"].sort(
            key=lambda s: (bool(s["notes"]), s["role"] != "Regular", s["load"], s["person"])
        )
    return [b for b in blocks.values() if b["active"] or any(i["blocking"] for i in b["invalid"])]


def metrics(blocks):
    return dict(
        required=sum(b["minimum"] for b in blocks),
        covered=sum(b["covered"] for b in blocks),
        missing=sum(b["missing"] for b in blocks),
        conflicts=sum(b["blocking"] for b in blocks),
        warnings=sum(len(b["warnings"]) for b in blocks),
        open=sum(b["open"] for b in blocks),
    )
