# Financial Planner

A self-hosted household finance app that runs entirely on Cloudflare: one Worker, one D1 database, and Cloudflare Access for login.

**Status: early rebuild.** The Dashboard, Expenditure, Investments and Planning pages work, with categorisation, statement uploads and bank sync. Bank sync has been tested against a stand-in, not yet a real bank.

## Set it up with Claude Code

You need a GitHub account (and the `gh` command signed in) and Node 22.18 or newer. Open [Claude Code](https://claude.com/claude-code) in a new, empty folder and paste this:

> Set up my own private copy of https://github.com/guyf/financial-planner for me. Start by reading the setup playbook at https://github.com/guyf/financial-planner/blob/main/docs/claude-setup/PLAYBOOK.md and follow it step by step. Ask me before you create anything.

Claude makes a private copy of this repository in your GitHub account, helps you create a new Cloudflare account (sign in with GitHub, so there is only one login), sets up the database, login and deploy, asks you about your household, and fills in your plan. Banking is optional: without it you answer a few questions about income and spending and the forecast runs on those. You give Claude temporary access to the new Cloudflare account through a token that you create and delete yourself. The steps are in [docs/claude-setup/PLAYBOOK.md](docs/claude-setup/PLAYBOOK.md). The app is built for UK households.

### Or from your browser, with nothing installed

This uses [Claude Code on the web](https://claude.ai/code), which needs a paid Claude plan. It is less tested than the route above.

1. On this page, click **Use this template** → **Create a new repository**, and choose **Private**.
2. Create a Cloudflare account at dash.cloudflare.com with **Continue with GitHub**. If it asks you to set a password, do.
3. In Cloudflare, My Profile → API Tokens → Create Token → Custom token, with a 7 day expiry. Give **Edit** to: Workers Scripts, Workers Builds Configuration, D1, Access: Apps and Policies, Access: Organizations, Identity Providers and Groups; and **Read** to Account Settings. This token lets Claude set up your new account, so use a new account that holds nothing else, and keep the token to yourself.
4. At claude.ai/code connect GitHub, then create a **new cloud environment that only you use**: network access **Limited** with `api.cloudflare.com` added to the allowed domains, and the environment variable `CLOUDFLARE_API_TOKEN` set to your token. Anthropic's documentation warns that environment variables are visible to anyone who uses the environment, which is why it must be yours alone.
5. Start a session on your new repository and say: *Set this up for me. Follow docs/claude-setup/PLAYBOOK.md and ask me before you create anything.*

When it is done, delete the token in Cloudflare and the variable in your environment.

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
