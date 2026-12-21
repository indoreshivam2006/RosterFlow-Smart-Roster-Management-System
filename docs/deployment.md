# Deployment and configuration

**[Live application](https://rosterflow-p6bu.onrender.com/overview?month=2027-01)** · [Render health check](https://rosterflow-p6bu.onrender.com/api/health)

The public deployment was checked in Chrome. Signed-out visitors saw fictional data. Manager login, all six sections, refresh while signed in and logout worked. The health endpoint returned `ready: true`. Keep manager credentials out of this repository.

**Local application** · [RosterFlow](http://127.0.0.1:8000) · [Database readiness](http://127.0.0.1:8000/api/health)

The repository includes a Dockerfile, a PostgreSQL Compose configuration and a Render blueprint. The local application runs without Docker using [the Windows setup](../README.md#run-locally).

## Choose an access policy

| Intended use | REQUIRE_LOGIN | ALLOW_PUBLIC_REGISTER | OPS_DEMO_PASSWORD |
| --- | --- | --- | --- |
| Local fictional data with self-registration | 0 | 1 | Leave empty |
| Public viewing with a preconfigured manager | 0 | 0 | Set a secret |
| Private viewing with a preconfigured manager | 1 | 0 | Set a secret |

All changes and previews require a valid manager session. When a password is configured, each **new** workspace gets `manager@rosterflow.local`. Sign in using that email and the configured secret. Existing accounts keep their original passwords. If self-registration is disabled and a fresh workspace has no configured manager, visitors cannot edit.

Workspaces are scoped to a browser profile. A sign-in in another profile uses its own roster and accounts. Keep the sample data fictional. See [access and reporting](../SECURITY.md).

## Environment

The Python process reads environment variables directly. PowerShell users can set `$env:REQUIRE_LOGIN = "0"` before starting the app. Compose reads a local `.env` file. Never include that file in the source archive.

| Variable | Behaviour |
| --- | --- |
| DATABASE_URL | Defaults to `sqlite:///roster.db` locally. Set a persistent PostgreSQL URL for the container. |
| POSTGRES_PASSWORD | Required for Compose. Use a URL-safe random value. |
| SECURE_COOKIE | Use 0 on local HTTP and 1 on HTTPS. |
| OPS_DEMO_PASSWORD | Optional initial manager password of 12–128 characters. Set it through the hosting secret manager. |
| ALLOW_PUBLIC_REGISTER | When blank, registration is enabled only if `REQUIRE_LOGIN` is off and no initial manager password is supplied. |
| ALLOWED_ORIGINS | Comma-separated origins including scheme and port when applicable. |
| TRUST_PROXY_HEADERS | Enable only when a trusted proxy overwrites forwarded host, protocol and client headers. |
| DISABLE_DOCS | Defaults to 1 (interactive API docs hidden). Set 0 only locally to inspect `/docs`. Private viewing always hides them. |
| MAX_DEMO_SPACES | Defaults to 200 browser workspaces. When all active slots are occupied new visits can return 429. |
| PORT | Container port, default 8000. |

## Local PostgreSQL with Compose

1. Copy [the example environment file](../.env.example) to `.env`, set `POSTGRES_PASSWORD` and choose the access policy.
2. Free local ports 5432 and 8000, then run `docker compose up --build`. Startup migrates the database and populates sample records.
3. Check `/api/health` and open the application. Confirm that the initial permissions match your settings.
4. Sign in, save a change, run `docker compose restart app` and reload the same browser. Verify the saved revision and activity entry.
5. Use `docker compose down` to stop the services while keeping the named database volume.

## Hosted service

1. Connect the current repository to the host and provision a persistent PostgreSQL database. Use [the Render blueprint](../render.yaml) or build [the Dockerfile](../Dockerfile) from the repository root.
2. Set `DATABASE_URL` and the access policy. The blueprint disables public registration, so configure `OPS_DEMO_PASSWORD` before creating any browser workspace.
3. Set `SECURE_COOKIE=1`, `DISABLE_DOCS=1` and `ALLOWED_ORIGINS` to the actual HTTPS origin. Check proxy header handling and configure rate limits at the edge.
4. Use `/api/health` for readiness. Start with one instance to avoid concurrent migrations. Move migrations to a single release job before scaling out.
5. Verify the public URL from a clean browser. Test viewing, login, preview, save, reload, sign-out and access from another profile. Confirm the public origin serves both UI and API. Check the repository link while signed out before sharing it.

[Verification record](acceptance.md) · [Project overview](../README.md)
