# Implementation notes

## Navigation

The six Next.js App Router pages use one shared [workspace shell](../web/app/workspace-shell.tsx). The root URL also opens Overview. [Navigation](../web/app/navigation.ts) reads the month, tab and filters from the URL. Section and month changes create history entries. Filter changes replace the current entry so typing a search does not fill browser history. Dialogs remain local to the active screen.

FastAPI serves the exported HTML file for each section and the matching Next.js navigation assets. When hosting the static files separately, map each extensionless page path to its own HTML file and preserve the exported navigation payloads.

## From request to monthly roster

1. [The web client](../web/app/client.ts) requests `GET /api/rosters/{YYYY-MM}`. [FastAPI](../api/main.py) resolves the workspace cookie, loads its records and returns a revision together with the month.
2. [The seed](../api/seed.py) creates the fictional organisation on first use. Each pod has a lead. A service links a brand, process and daily time interval. A dated allocation gives an employee regular or backup eligibility. A duty identifies actual scheduled work.
3. [The calendar](../api/domain.py) expands every service for every date, including closed days. A dated override takes precedence. Otherwise the service inherits its brand calendar or uses its own. Holiday operation and open weekdays are separate checks. A weekday minimum can override the normal minimum.
4. [The solver](../api/solver.py) treats valid manual assignments as fixed and respects manual exclusions. Each available person and block gets a yes/no assignment variable. Overlapping choices for one person cannot both be selected.
5. [The validator](../api/domain.py) checks the resulting duties against actual eligibility, working hours, absences, overlaps and current service times. [The schedule views](../web/app/schedule.tsx) use the same validated blocks for company, pod, employee, brand and process filters.

## Coverage arithmetic

A service earns `min(valid employees, minimum)` positions. Its shortfall is `max(0, minimum − valid employees)`. The monthly ratio uses the sum of credited positions divided by the sum of minimums. When no positions are required, the interface says **No coverage required**.

| State on 11 January 2027 | River CS | River ACC | Grove CS | Total credited |
| --- | ---: | ---: | ---: | ---: |
| Initial draft | 1/1 | 1/1 | 3/2 | 4/4 |
| Rahul on leave | 0/1 | 0/1 | 3/2 | 2/4 |
| Priya covers the morning | 1/1 | 0/1 | 3/2 | 3/4 |
| Priya covers both intervals | 1/1 | 1/1 | 3/2 | 4/4 |

The first three columns show assigned staff divided by the minimum. Grove's third employee provides a buffer within Grove. [The small regression test](../tests/test_example.py) verifies each total.

## Solver priorities and limits

The first solve has six seconds. Its weighted objective prioritises fewer unfilled positions, then rewards regular owners and retained assignments while penalising preference conflicts. If it proves optimality, the second solve fixes that score and spends up to three seconds balancing monthly duty counts. The first plan remains available if the second solve times out.

`OPTIMAL` describes the first objective. `FEASIBLE` means a usable plan was found without proof that it is best. Neither status guarantees full staffing. A plan can optimally leave a position vacant if no qualified person can work it.

Operating dates use Asia/Kolkata. Date ranges are inclusive. Intervals include their start and exclude their finish, so adjacent shifts are allowed. An employee must cover an entire interval. Overnight duties, flexible weekly rest and overtime rules are outside this model.

## Access and transactions

[Manager sessions](../api/auth.py) belong to the current browser workspace. [The interface](../web/app/workspace-shell.tsx) hides change controls and shows fictional sample data in View mode. The API independently checks the session before returning saved records, history, audit logs, previews or writes. `validate` returns sample data when signed out (`REQUIRE_LOGIN=0`) and reads stored state only for a signed-in manager. Signing out broadcasts a reload across tabs and clears cached data.

A change sends the expected revision with `POST /api/rosters/{YYYY-MM}`. [The store](../api/db.py) advances the revision only if it still matches. Another tab's intervening edit produces HTTP 409. [The action service](../api/actions.py) applies the change, reloads the workspace and compares validated blocks. A preview rolls back the transaction, including its revision and history. A confirmed change commits and logs its author.

Unfilled requirements, invalid manual locks and overlapping duties block finalisation. A later change to a finalised schedule can reopen it as a revised draft. The original snapshot remains available through [CSV export](../web/app/export.tsx).

## Holiday import

The calendar comes from the pinned Python `holidays` package. Managers can choose a year and an available region under **Availability → Holidays → Sync India holidays**. Existing dates are retained. The preview lists new dates and shows how the resulting calendar would affect generated months. Managers should verify dates against the client's operating policy before confirmation.

[Project overview](../README.md) · [Test evidence](acceptance.md)
