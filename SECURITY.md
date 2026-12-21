# Access and reporting

RosterFlow uses fictional scheduling data. Browser workspaces are isolated by an HTTP-only cookie. Accounts belong to a workspace. Clearing cookies or opening another browser profile creates a different workspace.

## Permissions

| Capability | Visitor, default settings | Signed-in manager |
| --- | --- | --- |
| Read rosters, current records and CSV exports | Fictional sample data only | Saved workspace data & finalised snapshots |
| Read saved workspace history and finalised versions | No (HTTP 401) | Yes |
| Recalculate coverage without changes | Sample data only | Yes |
| See the last update | Timestamp only | Timestamp, actor and change details |
| Open manager activity and login logs | No (HTTP 401) | Yes |
| Submit a change preview, edit, delete, sync, generate, reset or finalise | No (HTTP 401) | Yes, subject to validation |

Access checks run on the API before a command can advance the revision. Signing out revokes the manager session and preserves the workspace. Expiry also removes edit access. Passwords are stored as salted scrypt hashes and only digests of session tokens are stored.

## Configuration

- `REQUIRE_LOGIN=1` also hides roster reads, history and validation until sign-in. It leaves the health, clock and holiday reference endpoints available.
- `ALLOW_PUBLIC_REGISTER=1` lets a visitor initialise a single manager account on a pristine, manager-free workspace (`revision == 1`) and signs them in immediately. After a manager exists, public self-registration is closed (`403`) so someone using a logged-out browser cannot register another account. Use only with fictional data. Set `0` to close self-registration. By default registration is open only when private viewing and the initial password are both unset or disabled.
- `OPS_DEMO_PASSWORD` provisions `manager@rosterflow.local` in newly created workspaces. Supply a private value of 12–128 characters. This setting does not change existing accounts. Use a private channel to share credentials.
- Manager sessions expire after 30 days or seven idle days by default. Workspace expiry and capacity pruning are separate. Unowned workspaces can be removed after an hour of inactivity when capacity is reached; manager-owned workspaces stay protected until `SESSION_TTL_SECONDS`.
- Interactive OpenAPI docs (`/docs`, `/redoc`, `/openapi.json`) are disabled by default (`DISABLE_DOCS=1`).

For HTTPS set `SECURE_COOKIE=1`, keep `DISABLE_DOCS=1` and set explicit `ALLOWED_ORIGINS`. Trust forwarded headers only behind a proxy that replaces them. Keep database credentials out of source control. Use edge rate limiting alongside the in-process limits.

The application has one manager role and no cross-device organisation directory. Keep real employee records outside this evaluation installation.

## Reporting

Send a private report to the repository owner with the affected endpoint, impact and reproduction steps using fictional records. Omit passwords, tokens and personal data.

[Deployment settings](docs/deployment.md)
