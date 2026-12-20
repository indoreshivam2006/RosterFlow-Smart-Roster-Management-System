import holidays as holiday_lib

from api.db import DomainError, uid
from api.domain import dates, index, key, metrics, overlaps, restrictions, validate
from api.forms import forms
from api.seed import seed
from api.solver import generate

INDIA_SUBDIVS = set(holiday_lib.country_holidays("IN").subdivisions)


def india_holidays(year: int, state: str = "") -> list[dict[str, str]]:
    """Return official-calendar India government holidays for a year and optional state code."""
    code = (state or "").strip().upper()
    if code and code not in INDIA_SUBDIVS:
        raise DomainError(f"Unsupported India state code '{code}'.")
    cal = holiday_lib.country_holidays("IN", years=year, subdiv=code or None)
    return [
        dict(day=d.isoformat(), name=str(n)[:80])
        for d, n in sorted(cal.items())
    ]


def require(ok, msg):
    if not ok:
        raise DomainError(msg)


def edit_duty(store, month, data, cmd, row):
    require(month in index(data["rosters"]), "Generate the month first.")
    old = index(data["duties"]).get(cmd.id)
    if cmd.id:
        require(old and old["month"] == month, "Duty not found for this month.")
    if cmd.op == "remove":
        require(old, "Select the duty to remove.")
        # Removing an already-excluded row restores the person to the solver pool.
        if old["source"] == "removed":
            return store.change("duties", cmd.id, None)
        checked_old = validate(data, month)
        block_old = next((b for b in checked_old if key(b) == key(old)), None)
        is_invalid = not block_old or any(i["id"] == old["id"] for i in block_old["invalid"])
        if is_invalid or old["source"] == "manual":
            # Delete invalid duties (and removed manual locks unless blocking auto) cleanly;
            # tombstone only valid auto duties so regeneration keeps explicit removals off.
            return store.change("duties", cmd.id, None)
        return store.change("duties", cmd.id, dict(source="removed"))
    require(row["day"].startswith(month), "Choose a day within this roster.")
    people = index(data["people"])
    require(row["person"] in people, "Employee not found.")
    current = [d for d in data["duties"] if d["id"] != cmd.id]
    checked = validate(dict(data, duties=current), month)
    block = next((b for b in checked if key(b) == key(row)), None)
    require(block, "Service is inactive or missing.")
    reason, _ = restrictions(data, block, people[row["person"]])
    require(not reason, reason)
    previous = next(
        (d for d in data["duties"] if key(d) == key(row) and d["person"] == row["person"]), None
    )
    if previous and previous["id"] != cmd.id and previous["source"] != "removed":
        require(
            any(d["id"] == previous["id"] for d in block["invalid"]),
            "This person is already assigned.",
        )
    ignored = {i["id"] for b in checked for i in b["invalid"] if not i["blocking"]}
    for d in current:
        if d["id"] in ignored:
            continue
        if (
            d["day"] != row["day"]
            or d["person"] != row["person"]
            or d["source"] == "removed"
            or key(d) == key(row)
        ):
            continue
        if overlaps(d, block):
            require(
                False,
                f"Overlaps an existing duty from {d['start']} to {d['finish']}. Review the employee's day.",
            )
    values = dict(row, month=month, start=block["start"], finish=block["finish"], source="manual")
    # Swapping a duty deletes the replaced row rather than blacklisting the old employee.
    if old and (not previous or old["id"] != previous["id"]):
        store.change("duties", cmd.id, None)
    if previous:
        store.change("duties", previous["id"], values)
    else:
        store.insert("duties", dict(values, id=uid()))


def edit(store, month, data, cmd):
    table = cmd.table
    require(table in forms, "Select a record type.")
    row = {}
    if cmd.op == "save":
        require(isinstance(cmd.data, forms[table]), "Fields do not match the selected record type.")
        row = cmd.data.model_dump(mode="json")
    if table == "duties":
        return edit_duty(store, month, data, cmd, row)
    old = index(data[table]).get(cmd.id)
    if cmd.id:
        require(old, "Record not found.")
    if cmd.op == "remove":
        require(
            old and table in ("rules", "holidays", "leads", "allocations"),
            "Archive this record instead.",
        )
        if table == "allocations":
            require(
                not any(
                    d["person"] == old["person"]
                    and d["service"] == old["service"]
                    and old["since"] <= d["day"] <= old["until"]
                    for d in data["duties"]
                ),
                "Assignment has roster history. Edit its end date to retire it safely.",
            )
        return store.change(table, cmd.id, None)
    if table == "people":
        if any(
            lead["person"] == cmd.id and (lead["pod"] != row["pod"] or not row["active"])
            for lead in data["leads"]
        ):
            raise DomainError("Choose another pod lead before moving or deactivating this person.")
        require(index(data["pods"]).get(row["pod"], {}).get("active"), "Choose an active pod.")
    if table == "pods" and not row["active"]:
        require(
            not any(p["active"] and p["pod"] == cmd.id for p in data["people"]),
            "Move active members before archiving a pod.",
        )
    if table == "leads":
        person = index(data["people"]).get(row["person"])
        require(
            person and person["active"] and person["pod"] == row["pod"],
            "Choose an active member of this pod.",
        )
        require(
            not any(lead["id"] != cmd.id and lead["pod"] == row["pod"] for lead in data["leads"]),
            "This pod already has a lead. Edit the existing lead instead.",
        )
        require(
            not any(
                lead["id"] != cmd.id and lead["person"] == row["person"] for lead in data["leads"]
            ),
            "This employee already leads another pod.",
        )
    if table == "allocations":
        if not old:
            person = index(data["people"]).get(row["person"])
            require(person and person["active"], "Choose an active employee.")
            svc = index(data["services"]).get(row["service"])
            require(svc and svc["active"], "Choose an active service.")
        for a in data["allocations"]:
            if (
                a["id"] != cmd.id
                and a["person"] == row["person"]
                and a["service"] == row["service"]
            ):
                require(
                    a["since"] > row["until"] or a["until"] < row["since"],
                    "This person already has eligibility during those dates.",
                )
        if old:
            require(
                all(row[k] == old[k] for k in ("person", "service")),
                "End this allocation and add a separate one.",
            )
    if table == "availability" and row["status"] == "approved":
        for a in data["availability"]:
            if (
                a["id"] != cmd.id
                and a["person"] == row["person"]
                and a["status"] == "approved"
                and a["since"] <= row["until"]
                and row["since"] <= a["until"]
                and overlaps(a, row)
            ):
                raise DomainError(
                    f"Overlaps an existing approved {a['kind'].lower()} ({a['since']} to {a['until']}, {a['start']}–{a['finish']})."
                )
    if table == "services" and old:
        require(
            all(row[k] == old[k] for k in ("brand", "process")),
            "Archive the service and add a separate one.",
        )
    if cmd.id:
        store.change(table, cmd.id, row)
    else:
        store.insert(table, dict(row, id=uid()))


def view(data, month, revision):
    roster = index(data["rosters"]).get(month)
    blocks = validate(data, month)
    return dict(
        month=month,
        revision=revision,
        dates=dates(month),
        roster=roster,
        blocks=blocks,
        metrics=metrics(blocks),
        records={k: v for k, v in data.items() if k != "duties"},
    )


def regenerate(store, data, month):
    status, rows = generate(data, month)
    if month in index(data["rosters"]):
        store.change("rosters", month, dict(status="Draft", solver=status))
    else:
        store.insert("rosters", dict(id=month, status="Draft", solver=status))
    existing = {
        (*key(d), d["person"]): d
        for d in data["duties"]
        if d["month"] == month and d["source"] == "auto"
    }
    new = []
    for row in rows:
        old = existing.pop((*key(row), row["person"]), None)
        if not old:
            new.append(dict(row, id=uid()))
        elif old["start"] != row["start"] or old["finish"] != row["finish"]:
            store.change("duties", old["id"], row)
    for d in existing.values():
        store.change("duties", d["id"], None)
    store.insert("duties", *new)


def impact(before, after):
    original = {key(b): b for b in before}

    def summary(block):
        return dict(
            open=block.get("open", False),
            minimum=block.get("minimum", 0),
            assigned=sorted(d["person"] for d in block.get("assigned", [])),
            invalid=sorted(
                (i["person"], i["reason"], i["blocking"]) for i in block.get("invalid", [])
            ),
            warnings=sorted((w["person"], w["reason"]) for w in block.get("warnings", [])),
            blocking=block.get("blocking", False),
            start=block.get("start"),
            finish=block.get("finish"),
        )

    changes = []
    for b in after:
        old = original.pop(key(b), {})
        if summary(old) != summary(b):
            changes.append(
                dict(day=b["day"], service=b["service"], before=summary(old), after=summary(b))
            )
    for b in original.values():
        if b["open"] or b.get("invalid"):
            changes.append(
                dict(day=b["day"], service=b["service"], before=summary(b), after=summary({}))
            )
    return changes


def execute(store, month, cmd):
    data = store.load()
    if cmd.op == "reset":
        require(cmd.confirm, "Confirm restore first.")
        store.reset()
        seed(store)
        return view(store.load(), "2027-01", cmd.revision + 1)
    if cmd.op == "generate":
        require(
            cmd.preview or cmd.confirm or month not in index(data["rosters"]),
            "Review the replacement draft before confirming.",
        )
        regenerate(store, data, month)
    elif cmd.op == "sync_holidays":
        require(cmd.year is not None, "Choose a year to sync.")
        existing_days = {h["day"] for h in data["holidays"]}
        to_add = [
            dict(id=uid(), day=h["day"], name=h["name"])
            for h in india_holidays(cmd.year, cmd.state or "")
            if h["day"] not in existing_days
        ]
        store.insert("holidays", *to_add)
    elif cmd.op == "finalise":
        require(month in index(data["rosters"]), "Generate this month first.")
        snapshot = view(data, month, cmd.revision + 1)
        require(
            not snapshot["metrics"]["conflicts"], "Resolve blocking conflicts before finalising."
        )
        store.change("rosters", month, dict(status="Finalised"))
        snapshot["roster"]["status"] = "Finalised"
    else:
        edit(store, month, data, cmd)
    updated = store.load()
    effects = []
    for r in updated["rosters"]:
        m = r["id"]
        if cmd.op == "finalise" or (m != month and (cmd.op == "generate" or cmd.table == "duties")):
            continue
        before = validate(data, m) if m in index(data["rosters"]) else []
        after = validate(updated, m)
        changed = impact(before, after)
        # Only reopen a Finalised month when actual schedule facts (coverage, validity,
        # duties, warnings, or operating hours) changed — not for cancelled/unrelated entries.
        if changed:
            if r["status"] == "Finalised":
                store.change("rosters", m, dict(status="Revised draft"))
                r["status"] = "Revised draft"
            effects.append(
                dict(month=m, count=len(changed), changes=changed, metrics=metrics(after))
            )
    result = view(updated, month, cmd.revision + 1)
    result["effects"] = effects
    store.insert(
        "history",
        dict(
            id=uid(),
            revision=cmd.revision + 1,
            month=month,
            action=cmd.op,
            payload=snapshot if cmd.op == "finalise" else cmd.model_dump(mode="json"),
        ),
    )
    return result
