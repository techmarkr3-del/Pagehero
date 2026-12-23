# Page Hero

Page Hero is a multi-tenant SaaS for businesses that run Facebook Pages. It gives them one Messenger inbox for every Page, turns contacts into labelled leads, and sends Meta-approved **Utility** (transactional) templates in paced bulk campaigns. It also covers team seats with strict access control, referrals, manually verified billing, and a separate Super Admin console.

## What's in this repo

| Path | What it is |
| --- | --- |
| `server/` | Node 22 + Express 5 + TypeScript API, Postgres schema and migrations, campaign queue worker, Meta Graph API client and a built-in Meta simulator |
| `web/` | React 19 + Vite + Tailwind 4 app: the marketing site, the customer dashboard and the Super Admin console |
| `docs/` | Architecture notes and the Meta go-live checklist |

## Quick start (local)

You need Node 22+ and PostgreSQL 14+.

```bash
# 1. Database
createuser -P pagehero            # password: pagehero
createdb -O pagehero pagehero

# 2. Install and configure
npm install
cp server/.env.example server/.env   # then set ADMIN_EMAIL / ADMIN_PASSWORD

# 3. Schema + plans + demo workspace
npm run seed -w server -- --demo

# 4. Run API (port 4000) and web (port 5173)
npm run dev
```

Open http://localhost:5173.

- **Demo owner:** `owner@demo.pagehero.test` / `demo12345`
- **Demo employee** (Page-restricted inbox agent): `agent@demo.pagehero.test` / `demo12345`
- **Super Admin:** http://localhost:5173/admin/login with the `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`. The first sign-in enrols an authenticator app, because 2FA is mandatory.

With `SMTP_HOST` empty, emails such as invites, resets and confirmations are printed to the server console and listed at `GET /api/dev/outbox`.

### Meta simulator

`META_MODE=mock` is the default outside production. It swaps the Graph API for a local simulator, so the whole product works before Meta App Review:

- **Connect with Facebook** returns three sample Pages.
- On the Pages screen, **Simulate message** pushes a Messenger message through the real webhook pipeline, so the inbox updates live.
- Clones from the Meta library are approved instantly. Custom templates are approved after about 8 seconds, through the template-status webhook path.
- Sends to PSIDs ending in `13` fail with a realistic Meta error, so you can see failure reporting.

Set `META_MODE=graph` along with `FB_APP_ID`, `FB_APP_SECRET` and `FB_WEBHOOK_VERIFY_TOKEN` to use the real Graph API. See [docs/meta-setup.md](docs/meta-setup.md).

## Tests

```bash
createdb -O pagehero pagehero_test
npm test
```

The suite runs against a real Postgres database. It covers the security checklist from the PRD:

- Cross-tenant access
- Unassigned-Page access returning 403
- Lead-assignment scope
- Server-side name, PSID and Page masking, plus masked-search leaks
- Privilege escalation and admin-only permissions
- Revoked and deactivated sessions
- Suspension
- Super Admin endpoint separation
- CSRF header
- Signed file URLs
- Webhook handshake and duplicate events
- Template validation, including promotional content
- Queue-based campaign sends with per-recipient errors and quota refunds
- Workspace quota and employee limits
- Approval flow
- Manual payment approval with referral bonus

## Sign in with Google

The sign-in page shows **Continue with Google** once `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. [docs/google-sign-in.md](docs/google-sign-in.md) has the setup steps.

## Production

```bash
npm run build              # builds web/dist and server/dist
cd server && npm start     # serves the API and the built web app on $PORT
```

Or use `docker compose up --build`, which starts one web process and one worker process. Set `RUN_WORKER=false` on web instances and `RUN_WEB=false` on worker instances to scale them separately. In production you must set `SESSION_SECRET` and `TOKEN_ENCRYPTION_KEY`, and `META_MODE` defaults to `graph`.

### Deploy to Render

`render.yaml` is a Render Blueprint that creates one Docker web service (API, web app and campaign worker in one process) and a Postgres database, both on free plans. In Render, choose **New > Blueprint**, pick this repository, and enter `ADMIN_EMAIL` and `ADMIN_PASSWORD` when asked. Render generates `SESSION_SECRET` and `TOKEN_ENCRYPTION_KEY`, and `APP_URL` falls back to the service's public URL.

The Blueprint keeps the Meta simulator on (`META_MODE=mock`) and sets `SEED_ON_START=true` and `SEED_DEMO=true`, so plans, the Super Admin and the demo workspace are created on first boot. Without SMTP, emails such as sign-up verification links appear in the service's logs.

Free-plan limits: the service sleeps after 15 minutes idle and takes about a minute to wake, the free database expires after 30 days, and uploaded receipts are lost on restart. Before real customers, move to paid plans, add SMTP, and turn `SEED_DEMO` off.

### Deploy to Railway (no card needed)

Railway's free trial and Free plan don't ask for a card. `railway.json` tells Railway to build the Dockerfile and health-check `/api/health`.

1. In Railway, create a project from this GitHub repository, and add a **PostgreSQL** database to the same project.
2. On the Page Hero service, set these variables:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `META_MODE` = `mock`, `SEED_ON_START` = `true`, `SEED_DEMO` = `true`
   - `AUTO_SECRETS` = `true`
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD` for the Super Admin console
3. Under **Settings > Networking**, click **Generate Domain**. `APP_URL` falls back to that domain.

`AUTO_SECRETS=true` generates `SESSION_SECRET` and `TOKEN_ENCRYPTION_KEY` on the first boot and keeps them in the database. That's fine for a demo, but set both variables yourself before connecting real Facebook Pages. On the Free plan, the service sleeps after a few minutes idle and wakes on the next visit.

See [docs/architecture.md](docs/architecture.md) for how tenancy, permissions, privacy masking, the queue and billing fit together.
