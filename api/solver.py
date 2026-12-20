from collections import defaultdict

from ortools.sat.python import cp_model

from api.db import DomainError
from api.domain import index, key, overlaps, restrictions, validate


def generate(data, month):
    model = cp_model.CpModel()
    people = index(data["people"])
    existing = {
        (d["day"], d["service"], d["person"]): d for d in data["duties"] if d["month"] == month
    }
    locked = [d for d in existing.values() if d["source"] != "auto"]
    manual = dict(data, duties=locked)
    blocks = validate(manual, month)
    choices = []
    shifts = defaultdict(list)
    person_vars = defaultdict(list)
    fixed_load = defaultdict(int)
    for b in blocks:
        for d in b["assigned"]:
            fixed_load[d["person"]] += 1
    deficits = []
    rewards = []
    # Keep invalid locks for review but never let them satisfy a minimum.
    for block in blocks:
        if not block["open"]:
            continue
        fixed = len(block["assigned"])
        candidates = []
        for person, role in sorted(block["roles"].items()):
            identity = (*key(block), person)
            old = existing.get(identity)
            if old and old["source"] != "auto":
                continue
            reason, notes = restrictions(data, block, people[person])
            if reason or any(
                d["person"] == person
                and d["day"] == block["day"]
                and d["source"] == "manual"
                and overlaps(d, block)
                for d in locked
            ):
                continue
            x = model.new_bool_var("/".join(identity))
            for other, y in shifts[block["day"], person]:
                if overlaps(other, block):
                    model.add(x + y <= 1)
            shifts[block["day"], person].append((block, x))
            person_vars[person].append(x)
            candidates.append(x)
            duty = dict(
                day=block["day"],
                month=month,
                service=block["service"],
                person=person,
                start=block["start"],
                finish=block["finish"],
                source="auto",
            )
            choices.append((x, duty))
            score = 4 + 8 * (role == "Regular") + 2 * bool(old) - 13 * bool(notes)
            rewards.append(x * score)
        model.add(sum(candidates) <= max(0, block["target"] - fixed))
        missing = model.new_int_var(0, block["minimum"], "missing")
        model.add(missing >= block["minimum"] - fixed - sum(candidates))
        deficits.append(missing)
    # Tier 1: minimise unmet minimums. Tier 2: favour regular owners, existing duties and prefs.
    # Tier 3 (solved lexicographically below): balance load (sum of squared loads) across staff.
    # Two linear passes keep solving fast and preserve strict priority with no huge coefficients.
    solver = cp_model.CpSolver()
    solver.parameters.num_search_workers = 1
    solver.parameters.max_time_in_seconds = 6
    primary_expr = (1 + 15 * len(choices)) * sum(deficits) - sum(rewards)
    model.minimize(primary_expr)
    result = solver.solve(model)
    if result not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        raise DomainError("No draft saved. Solver status " + solver.status_name(result))
    primary_value = round(solver.objective_value)
    # Pass 2: pin the optimal shortage+reward objective and minimise sum(load^2) for fairness.
    # Only run when optimising to OPTIMAL and multiple staff share work (fast tie-break).
    status_name = solver.status_name(result)
    best_duties = [d for x, d in choices if solver.value(x)]
    if result == cp_model.OPTIMAL and any(len(vs) > 0 for vs in person_vars.values()):
        model.add(primary_expr == primary_value)
        sq_terms = []
        for pid, vs in sorted(person_vars.items()):
            cap = fixed_load[pid] + len(vs)
            load_var = model.new_int_var(fixed_load[pid], cap, f"load_{pid}")
            model.add(load_var == fixed_load[pid] + sum(vs))
            sq_var = model.new_int_var(fixed_load[pid] ** 2, cap**2, f"sq_{pid}")
            model.add_multiplication_equality(sq_var, [load_var, load_var])
            sq_terms.append(sq_var)
        model.minimize(sum(sq_terms))
        # Seed pass 2 with pass 1 solution so a timeout always preserves a valid OPTIMAL draft.
        for x, _ in choices:
            model.add_hint(x, int(solver.value(x)))
        solver2 = cp_model.CpSolver()
        solver2.parameters.num_search_workers = 1
        solver2.parameters.max_time_in_seconds = 3
        result2 = solver2.solve(model)
        if result2 in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            best_duties = [d for x, d in choices if solver2.value(x)]
    return status_name, best_duties
