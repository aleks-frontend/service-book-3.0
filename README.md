# Service Book 3.0

Back-office app for a repair shop. Stack and layout: [`techstack.md`](./techstack.md). Plan: [`implementation-plan.md`](./implementation-plan.md).

## Getting started

Requires Node.js 22 and a local Postgres.

1. Create three databases: `servicebook` (dev), `servicebook_test` (Vitest) and `servicebook_e2e` (Playwright).
2. `cp apps/backend/.env.example apps/backend/.env` and fill it in (`openssl rand -base64 32` for `BETTER_AUTH_SECRET`).
3. Install, migrate and seed a staff member:
   ```sh
   npm install
   npm run prisma:migrate -w @servicebook/backend
   npm run prisma:seed -w @servicebook/backend
   ```
4. Run `npm run dev:backend` and `npm run dev:admin-panel`, then open http://localhost:5173. Vite proxies `/api` to the backend.

There is no sign-up. Add more staff members with:

```sh
npm run staff:create -w @servicebook/backend -- <email> <password> [name]
```

5. Optional: fill the empty dev database with demo data (see [Demo data](#demo-data)):
   ```sh
   npm run seed:demo -w @servicebook/backend
   ```

## Demo data

`seed:demo` is the only seed tool for shop data. It fills an empty database with a fictional, deterministic computer-repair shop (customers, devices, price list, services, log entries, photos and the shop's Settings), for local development, QA and screenshots. It doesn't create staff members; use `prisma:seed` or `staff:create` for a login.

```sh
npm run seed:demo -w @servicebook/backend             # empty database only
npm run seed:demo -w @servicebook/backend -- --reset  # wipe the shop's data, then seed again
```

- Without `--reset` it refuses (exit code 1) if the database already holds any customer, device, service or action, so demo data never mixes with real data.
- `--reset` wipes customers, devices, actions, services, photos and the service number counter, and keeps staff members, sessions and accounts. It is refused unless `ALLOW_DEMO_RESET=true` is set in the environment. Set it on QA and demo deployments only, **never in production**.
- Photos are written through the configured photo storage, so it works with both the local filesystem and R2.

## Importing the old app's data

Export the Firebase database as JSON (the whole tree, or just its `ssot` node), then:

```sh
npm run import:legacy -w @servicebook/backend -- <export.json> --dry-run   # report only, writes nothing
npm run import:legacy -w @servicebook/backend -- <export.json>             # one transaction
```

Instead of a file, the import also takes the database's REST URL (`https://servicebook-fa47f.firebaseio.com/.json`), readable until its rules are locked.

The report lists the counts, every anomaly (imported, but not quite as it was) and every skipped record. Re-running is safe: records are upserted by legacy ID, imported services keep their numbers and public tokens, and their attached devices, lines and legacy remarks are refreshed from the export. Never commit a real export; the tests use the anonymised `apps/backend/test/fixtures/legacy/firebase-export.json`.

The production cutover (#18) is a wizard: `scripts/cutover.sh` walks through freezing the old app, importing into production, the spot-checks and locking Firebase.

## Scripts

| Command | What it does |
|---|---|
| `npm run typecheck` | Typechecks every workspace and the e2e tests |
| `npm run lint` | ESLint |
| `npm test` | Vitest + Supertest API tests against `TEST_DATABASE_URL` (wiped between tests) |
| `npm run test:e2e` | Builds for production and runs Playwright against `E2E_DATABASE_URL` (wiped every run) |
| `npm run seed:demo -w @servicebook/backend` | Seeds the demo shop into an empty database; `-- --reset` wipes and re-seeds where `ALLOW_DEMO_RESET=true` ([Demo data](#demo-data)) |
| `npm run eval:ai-polish -w @servicebook/backend` | Manual prompt eval of AI polish against the real model (see below). Not part of CI |
| `npm run build` then `npm start` | Production: Express serves the admin panel and `/api` from one origin ([ADR-0001](./docs/adr/0001-single-origin.md)) |

### AI polish prompt eval

`npm run eval:ai-polish -w @servicebook/backend` sends six sample customer reports (Serbian in Latin, in Cyrillic and without diacritics, Hungarian, English, terse notes) and seven sample service descriptions (the same, without English, plus one with swearing and terse notes in Cyrillic) through the text polisher and the model `AI_POLISH_MODEL` names, and prints each input next to its output. It needs `AI_POLISH_MODEL` and `OPENAI_API_KEY` in `apps/backend/.env`, and stops with a message without them. Each run is thirteen real, paid calls (a fraction of a cent), so it isn't part of `npm test` or CI.

Run it after changing the prompt in `apps/backend/src/lib/textPolisher.ts` or switching models ([ADR-0007](./docs/adr/0007-ai-polish-through-a-paid-provider.md)). Check that every output keeps its input's language and script and adds no facts (parts, prices, causes, warranties), and that descriptions stay short, are punctuated and have no swearing left; the script flags a failure or a changed script, but language and facts need a human read. The samples live in `apps/backend/src/lib/polishEval.ts`.

## Deploying

Production runs on Railway as one service built from the root `Dockerfile`, plus Railway Postgres ([ADR-0001](./docs/adr/0001-single-origin.md)). Pushing to `master` deploys. The container runs `prisma migrate deploy` before starting, so migrations apply on every deploy.

Variables on the app service:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (Railway reference) |
| `BETTER_AUTH_SECRET` | A fresh `openssl rand -base64 32`, not the local one |
| `BETTER_AUTH_URL` | The public URL: the `https://….up.railway.app` one until the custom domain exists, then `https://servis.lisztrapszodia.in.rs` |
| `TRUSTED_ORIGINS` | Every exact URL staff log in on, comma-separated, e.g. `https://servis.lisztrapszodia.in.rs,https://app-production-xxxx.up.railway.app` (no wildcards, no trailing slash) |
| `R2_BUCKET` | The deployment's own private R2 bucket for photos ([ADR-0006](./docs/adr/0006-photos-in-private-r2.md)). Required: production won't start without it |
| `R2_ACCOUNT_ID` | The Cloudflare account ID |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | An R2 API token with Object Read & Write on that bucket only |
| `SENTRY_DSN` | DSN of the backend Sentry project |
| `VITE_SENTRY_DSN` | DSN of the admin-panel Sentry project. Inlined at build time (Docker build arg), so changing it needs a redeploy |
| `AI_POLISH_MODEL` | The AI polish model as `provider:model`, a dated snapshot: `openai:gpt-5.4-mini-2026-03-17` ([ADR-0007](./docs/adr/0007-ai-polish-through-a-paid-provider.md)). Leave it and the key unset to keep AI polish off, with its button hidden |
| `OPENAI_API_KEY` | A production-only key on a service account in the OpenAI `service-book` project, not the local one. The project's model allow-list (Project settings → Limits) must include that snapshot |

Railway sets `PORT` itself. Don't set the `SEED_STAFF_*` variables on the service; pass them once when seeding. Never set `AI_POLISH_FAKE` there: it's test-only and replaces the model with a fake. Never set `ALLOW_DEMO_RESET` either: it lets `seed:demo --reset` wipe the shop's data.

Create the first staff member from inside the running container (`railway ssh`, since the database is only reachable on Railway's private network):

```sh
cd /workspace/apps/backend
SEED_STAFF_EMAIL=<email> SEED_STAFF_PASSWORD=<password> SEED_STAFF_NAME=<name> npm run prisma:seed
# more staff members later:
npm run staff:create -- <email> <password> [name]
```

To check error reporting:

- **Backend:** log in and open `/api/debug/error`. It throws, and the error should appear in the backend Sentry project.
- **Admin panel:** on any page, run `setTimeout(() => { throw new Error("Sentry admin panel test") })` in the browser console. It should appear in the admin-panel Sentry project. A plain `throw` typed into the console isn't reported; the `setTimeout` makes it a real uncaught error.
