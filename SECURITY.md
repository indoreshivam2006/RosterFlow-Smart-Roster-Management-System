# Access and reporting

RosterFlow uses fictional scheduling data. Browser workspaces are isolated by an HTTP-only cookie. Accounts belong to a workspace. Clearing cookies or opening another browser profile creates a different workspace.

## Permissions

| Capability | Visitor, default settings | Signed-in manager |
| --- | --- | --- |
| Read rosters, current records, history and CSV exports | Yes | Yes |
| Recalculate coverage without changes | Yes | Yes |
| See the last update | Timestamp only | Timestamp, actor and change details |
| Open manager activity and login logs | No | Yes |
| Submit a change preview, edit, delete, sync, generate, reset or finalise | No | Yes, subject to validation |

Access checks run on the API before a command can advance the revision. Signing out revokes the manager session and preserves the workspace. Expiry also removes edit access. Passwords are stored as salted scrypt hashes and only digests of session tokens are stored.

## Configuration

- `REQUIRE_LOGIN=1` also hides roster reads, history and validation until sign-in. It leaves the health, clock and holiday reference endpoints available.
- `ALLOW_PUBLIC_REGISTER=1` lets a visitor create a manager account for their own workspace and signs them in immediately. Use only with fictional data. Set `0` to close self-registration. By default registration is open only when private viewing and the initial password are both unset or disabled.
- `OPS_DEMO_PASSWORD` provisions `manager@rosterflow.local` in newly created workspaces. Supply a private value of 12–128 characters. This setting does not change existing accounts. Use a private channel to share credentials.
- Manager sessions expire after 30 days or seven idle days by default. Workspace expiry and capacity pruning are separate. Workspaces can be removed after an hour of inactivity when capacity is reached.

For HTTPS set `SECURE_COOKIE=1`, `DISABLE_DOCS=1` and explicit `ALLOWED_ORIGINS`. Trust forwarded headers only behind a proxy that replaces them. Keep database credentials out of source control. Use edge rate limiting alongside the in-process limits.

The application has one manager role and no cross-device organisation directory. Keep real employee records outside this evaluation installation.

## Reporting

Send a private report to the repository owner with the affected endpoint, impact and reproduction steps using fictional records. Omit passwords, tokens and personal data.

[Deployment settings](docs/deployment.md)
