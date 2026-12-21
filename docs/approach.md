# How RosterFlow plans coverage

RosterFlow models demand for each brand, process and time interval before assigning employees. OR-Tools CP-SAT selects eligible staff and a separate validator checks the saved duties against the calendar, absences and overlaps. Managers preview changes, resolve remaining shortages and finalise a version they can export later.

## Why model intervals?

A day-level count would say that an employee covering River in the morning works that day. It would miss whether anyone covers River's afternoon process. RosterFlow creates two separate requirements. It can assign both to one person, split them between qualified people or show one as unfilled.

## Architecture

| Layer | Responsibility |
| --- | --- |
| Next.js, React and TypeScript | Six workspaces for planning and administration, filters, previews and CSV downloads |
| FastAPI and Pydantic | Validate commands, check the manager session and reject stale revisions |
| OR-Tools CP-SAT | Select compatible duties and balance duty counts when equivalent solutions exist |
| Python validation | Compute credited coverage and explain conflicts independently of the solver |
| SQLAlchemy and Alembic | Store roster revisions, snapshots, accounts and activity in SQLite or PostgreSQL |

FastAPI serves the static frontend and JSON API on one origin. Each browser profile gets its own fictional dataset. This makes evaluation repeatable, but it limits collaboration across devices. A shared organisation would need persistent organisation membership independent of browser cookies.

## Key trade-offs

- **Coverage first.** Fixed weekly offs, working hours and approved leave exclude assignments. Pending requests and preferred days are soft constraints. A shortage remains visible when no compatible choice exists.
- **Workload.** The second solve favours a lower sum of squared monthly duty counts. The objective counts duties, so a short shift and a long shift carry the same weight. Weekly offs remain fixed.
- **Change control.** Approving leave revalidates affected work without triggering a full regeneration. Previews roll back. Confirmed changes record the manager and revision. Finalised snapshots preserve the previous schedule when later edits reopen the draft.
- **Scale.** Global rule changes currently recheck every generated month. Restricting reads and validation to affected people and dates is the first scaling opportunity.

## Development assistance

AI-assisted development tools were used during implementation, testing, documentation and review. Runtime scheduling uses deterministic constraints and requires no AI account or API key.

[Implementation notes](learning-guide.md) · [Verification](acceptance.md) · [Project overview](../README.md)
