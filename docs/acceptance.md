# Verification record

The current release passed **23 backend tests and 11 browser tests** on Windows with Python 3.13.12, Node.js 25 and installed Chrome. The checks used fresh SQLite databases, all four migrations and fictional records. Playwright ran against the production frontend served by FastAPI. `npm audit` and `pip-audit` reported zero known vulnerabilities.

## Results

| Check | Observed result |
| --- | --- |
| Initial roster | 30 employees, four pods, 20 brands, 776 open blocks, 829 duties and 811 of 811 positions covered |
| Page navigation | All six paths opened directly. Refresh retained River and the selected day. Back and Forward restored the prior section and tab while the shared header stayed mounted. Changing month retained the brand and cleared the date. Rapid typing preserved the full search term in the URL. |
| Signed-out access | All five roster views display fictional sample data. Edit, assignment, removal, generation, finalisation and holiday import controls are hidden. Saved workspace records, history and finalised snapshots stay hidden. The footer shows View mode and only the last update timestamp. |
| API permissions | Guest previews, writes and saved history return 401 without changing records or revision. Post-logout self-registration returns 403. Rechecking coverage returns sample data when signed out. Manager logs are private. A manager session from a different workspace cannot grant access. Private files (`.env`, `roster.db`, `.git/config`, source files, `/docs` by default) return 404. Auth validation errors redact submitted passwords. |
| Manager session | Registration, logout, subsequent login, mobile logout, session expiry and configured initial manager access passed. A saved change records its author. A preview leaves no update entry. |
| Calendar and holidays | Sunday, holiday, weekday and date overrides passed. The Maharashtra 2027 calendar returned 23 dates with the pinned library. Repeating the national import preserved existing dates. |
| Scheduling | Eligibility dates, fixed rest, preferred days, partial absences, incompatible shifts, constrained choices and leap-year dates passed. At Terra, three employees' monthly duty totals differed by at most one. |
| Sole owner | Rahul's absence on 11 January reduced monthly coverage to 809/811. Assigning Priya to each River shift restored both positions. An unavailable Priya was excluded. |
| Shared and cross-brand work | Grove absorbed one absence and lost one position after a second. Priya covered Luma and Indigo Lane on 14 January in separate intervals. |
| Editing and finalisation | Ineligible assignments and overlapping duties were rejected. A stale tab could not overwrite newer work. Locks survived regeneration. The saved CSV snapshot retained original assignments after edits. |
| Layout and recovery | The six destinations fit a 390 px viewport. Navigation, API failure recovery, retry and saved data after reload passed. |
| Build and code quality | Next.js production build, TypeScript, ESLint, Ruff and Docker Compose configuration validation passed. |

## Reproduce locally

Install the project as described in the [README](../README.md#run-locally). Run the following commands from the project root.

```powershell
.\.venv\Scripts\python -m pytest -q tests
.\.venv\Scripts\python -m ruff check api tests
npm.cmd --prefix web run build
npm.cmd --prefix web run check
npm.cmd --prefix web run lint
```

For the browser suite, start a separate test server from the project root. Use a fresh server per run. Ten tests register a manager, which reaches the registration limit for a five-minute window. The navigation test uses a signed-out workspace.

```powershell
$env:DATABASE_URL = "sqlite:///browser-tests.db"
$env:REQUIRE_LOGIN = "0"
$env:ALLOW_PUBLIC_REGISTER = "1"
$env:SECURE_COOKIE = "0"
.\.venv\Scripts\python -m alembic upgrade head
.\.venv\Scripts\python -m uvicorn api.main:app --host 127.0.0.1 --port 8010
```

Run Playwright in a second terminal. Chrome is the default. Set `BROWSER_CHANNEL` to `msedge` to use an installed Edge browser.

```powershell
$env:BASE_URL = "http://127.0.0.1:8010"
npm.cmd --prefix web test
```

## Screens and scope

[Desktop overview](screenshots/overview.png) · [Mobile overview](screenshots/mobile.png) · [Coverage gaps](screenshots/coverage.png) · [Indian holiday import](screenshots/holidays.png) · [Manager activity](screenshots/activity.png)

The backend run produced one Starlette warning about the test client's HTTP dependency. The mobile check used Chrome viewport emulation. Physical phones, Safari, a running Docker image, hosted PostgreSQL and a public HTTPS deployment were outside this run.

[API tests](../tests/test_api.py) · [Scheduling tests](../tests/test_engine.py) · [Coverage arithmetic](../tests/test_example.py) · [Browser tests](../web/tests/flows.spec.ts)
