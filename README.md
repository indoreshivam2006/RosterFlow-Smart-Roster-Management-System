# RosterFlow

**[Open RosterFlow on Render](https://rosterflow-p6bu.onrender.com/overview?month=2027-01)** · Explore January 2027 in View mode. Select **Sign in to edit** to use the manager credentials supplied privately.

RosterFlow helps operations managers plan a month of work across client brands. It generates a draft, shows which services are short of staff and checks the impact of changes before a manager saves them.

[Run locally](#run-locally) · [Access](#viewing-and-editing) · [Scheduling decisions](#scheduling-decisions) · [Test results](docs/acceptance.md) · [Deployment](docs/deployment.md)

![January overview showing service coverage, daily staffing, time off, pod capacity and workload distribution](docs/screenshots/overview.png)

The included January 2027 roster covers **811 of 811 required positions** across 776 open service blocks. It assigns 829 duties to 30 employees in four pods. Some services have more staff than their minimum. Each block earns coverage up to its own minimum, so extra staff at one client cannot hide a shortage at another.

## Run locally

Use Python 3.13, Node.js 24 or 25 and npm. From the project root in Windows PowerShell, run

```powershell
.\start.ps1
```

Open [RosterFlow on localhost](http://127.0.0.1:8000). The script installs dependencies, migrates SQLite, verifies the sample data, builds the web app if needed and starts FastAPI. Use `-Rebuild` after frontend changes, `-SetupOnly` to stop before serving or `-Port 8080` to change ports.

<details>
<summary>Manual installation and development</summary>

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m alembic upgrade head
.\.venv\Scripts\python -m api.seed
npm.cmd --prefix web ci
npm.cmd --prefix web run build
.\.venv\Scripts\python -m uvicorn api.main:app --host 127.0.0.1 --port 8000
```

For live development, add `--reload --reload-dir api` to the API command. Run `npm.cmd --prefix web run dev` in another terminal and use [port 3000](http://localhost:3000). Next.js forwards API requests to port 8000. Production uses the static export served by FastAPI.

</details>

## Viewing and editing

| Access | Available actions |
| --- | --- |
| **View mode** | Browse all six sections with fictional sample data, filter rosters, inspect shift details, recheck coverage and download the sample CSV. Saved workspace records, history and finalised snapshots stay private. The footer shows only the last update timestamp. |
| **Signed-in manager** | View saved workspace records, history and finalised snapshots. Add, edit, archive or remove records where allowed. Preview changes, assign replacements, sync holidays, generate and finalise rosters, and inspect activity and login logs. |

Select **Sign in to edit**. On a fresh, manager-free workspace, choose **Create account** and enter a name, email and password of 12–128 characters. Registration signs you in and closes public registration for that workspace. Use the profile menu to sign out, or the navigation drawer on mobile. Signing out returns the default workspace to View mode (sample data) and reloads open tabs.

Each browser profile gets an isolated workspace containing fictional records. Accounts, edits and saved versions belong to that workspace. Return with the same browser profile and cookies. A different browser or cleared cookies start a separate workspace. See [access settings and limitations](SECURITY.md) for restricted deployments.

## Workspace

Each section has its own URL. The shared navigation keeps your month, manager session and the most recent filters for each section as you move between pages. Refresh restores the current section and its filters. Back and Forward revisit previous sections and months. A month change clears a day from the previous month.

For example, [River coverage for January 2027](https://rosterflow-p6bu.onrender.com/coverage?month=2027-01&brand=river) opens the matching service blocks. A link shares the chosen view. Its data and permissions come from the recipient's own workspace. Avoid including private information in search terms when sharing URLs.

| Section | What to look for |
| --- | --- |
| [Overview](https://rosterflow-p6bu.onrender.com/overview) | Monthly coverage, daily staffing, pending time off, pod capacity and distribution of duty counts |
| [Monthly roster](https://rosterflow-p6bu.onrender.com/roster) | Company, pod, brand, process and employee schedules, service matrices and CSV exports of current or finalised versions |
| [Coverage](https://rosterflow-p6bu.onrender.com/coverage) | Missing staff, overlap conflicts, preference warnings, excluded employees and eligible replacements |
| [People & pods](https://rosterflow-p6bu.onrender.com/people) | Employee hours, fixed and preferred days off, team leads and dated service assignments |
| [Brands & rules](https://rosterflow-p6bu.onrender.com/brands) | Brand calendars, service hours, minimum and target headcount, weekday rules and date exceptions |
| [Availability](https://rosterflow-p6bu.onrender.com/availability) | Leave, comp-offs, unavailable hours and the Indian national or state holiday calendar |

![Two River shifts affected by approved leave with an available replacement](docs/screenshots/coverage.png)

The coverage table shows each affected interval separately. A suggested replacement earns coverage only after a manager confirms the assignment.

[Mobile overview](docs/screenshots/mobile.png) · [Holiday import](docs/screenshots/holidays.png) · [Manager activity](docs/screenshots/activity.png)

## Scheduling decisions

### 1. How do teams and clients fit together?

Each employee belongs to a pod. A lead is a member of that pod. A service combines a brand, process and time interval. An allocation qualifies a person as a regular or backup for a service during an inclusive date range. A duty represents actual scheduled work.

### 2. How is a roster generated and checked?

The calendar expands the selected month into service blocks. OR-Tools CP-SAT first minimises missing positions and then favours regular owners, continuity and preferences. A second pass balances duty counts among equivalent plans. A separate validator checks the resulting assignments and recalculates coverage.

### 3. How do single-owner and shared brands differ?

Sixteen of the 20 brands have one regular owner each. The other four have three regular employees, sometimes on separate processes and sometimes on the same one. At Grove, three employees can cover a minimum of two. One absence can leave full coverage.

### 4. What happens if a sole owner takes leave?

Rahul covers River customer support in the morning and abandoned cart conversions in the afternoon. Approved leave on 11 January removes credit for both shifts. The month drops to 809 of 811. Priya can cover both intervals because they do not overlap.

### 5. How are impossible schedules handled?

An incomplete draft can be saved. Missing positions, overlaps and invalid manual assignments block finalisation. Pending leave and preferred days off produce warnings. The manager can inspect the reasons for each exclusion before making a change.

### 6. Which decisions stay with the manager?

The system calculates demand, validates changes and ranks available replacements. Managers approve leave, confirm changes, decide when to regenerate and finalise the roster. This keeps a local repair from unexpectedly changing unrelated shifts.

### 7. What changes at twice the scale?

Measure month loading and solver time on a larger fixture. Index availability by employee and date, load only relevant months and recheck affected blocks after each change. Retain full validation before finalisation to catch missed dependencies.

### 8. What would another week buy?

A side-by-side comparison of drafts would show which duties move, how many gaps close and whose workload changes. That would help managers evaluate a proposed regeneration before replacing a working plan.

## Architecture and checks

The Next.js interface calls FastAPI over the same origin. SQLAlchemy stores workspaces in SQLite locally or PostgreSQL when configured. Alembic manages schema changes. Scheduling runs locally on the server without an external AI service.

- [Approach and system boundaries](docs/approach.md)
- [Implementation notes](docs/learning-guide.md)
- [Verification and test commands](docs/acceptance.md)
- [Hosting and environment variables](docs/deployment.md)
- [API health](http://127.0.0.1:8000/api/health) (set `DISABLE_DOCS=0` locally to enable `/docs`)
