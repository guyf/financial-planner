# Financial Planner

A self-hosted household finance app that runs entirely on Cloudflare: one Worker, one D1 database, and Cloudflare Access for login.

**Status: early rebuild.** The Dashboard, Expenditure, Investments and Planning pages work, with categorisation, statement uploads and bank sync. Bank sync has been tested against a stand-in, not yet a real bank.

## Set it up with Claude Code

You need a GitHub account (and the `gh` command signed in) and Node 22.18 or newer. Open [Claude Code](https://claude.com/claude-code) in a new, empty folder and paste this:

> Set up my own private copy of https://github.com/guyf/financial-planner for me. Start by reading the setup playbook at https://github.com/guyf/financial-planner/blob/main/docs/claude-setup/PLAYBOOK.md and follow it step by step. Ask me before you create anything.

Claude makes a private copy of this repository in your GitHub account, helps you create a new Cloudflare account (sign in with GitHub, so there is only one login), sets up the database, login and deploy, asks you about your household, and fills in your plan. Banking is optional: without it you answer a few questions about income and spending and the forecast runs on those. You give Claude temporary access to the new Cloudflare account through a token that you create and delete yourself. The steps are in [docs/claude-setup/PLAYBOOK.md](docs/claude-setup/PLAYBOOK.md). The app is built for UK households.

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
