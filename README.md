# Financial Planner

A self-hosted household finance app that runs entirely on Cloudflare: one Worker, one D1 database, and Cloudflare Access for login.

**Status: early rebuild.** The Dashboard, Expenditure, Investments and Planning pages work, including categorisation and statement uploads. Bank sync is still to come, so new transactions do not arrive by themselves yet.

## Run it locally

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run dev
```

`npm run check` runs the type check, lint and tests. To keep the local database outside the repository, for example when it holds real data, set `PLANNER_LOCAL_STATE` to a folder.

## Deploy your own

See [docs/setup.md](docs/setup.md). You need a Cloudflare account on the Workers Paid plan.

## How it fits together

See [docs/architecture.md](docs/architecture.md).

## Privacy

This repository holds no secrets or personal data, and yours should not either. Secrets live in the Cloudflare dashboard, and your financial data lives in your own D1 database. A pre-commit hook (`scripts/scan.mjs`) checks for common secret formats. To also block your own names or account numbers, list them in `~/.config/financial-planner/denylist.txt`.
