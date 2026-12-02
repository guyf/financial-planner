# Financial Planner

A self-hosted household finance app that runs entirely on Cloudflare: one Worker, one D1 database, and Cloudflare Access for login.

**Status: early rebuild.** The Dashboard, Expenditure, Investments and Planning pages work, with categorisation, statement uploads and bank sync. Bank sync has been tested against a stand-in, not yet a real bank.

## Set it up with Claude Code

You need a GitHub account (and the `gh` command signed in) and Node 22.18 or newer. Open [Claude Code](https://claude.com/claude-code) in a new, empty folder and paste this:

> Set up my own private copy of https://github.com/guyf/financial-planner for me. Start by reading the setup playbook at https://github.com/guyf/financial-planner/blob/main/docs/claude-setup/PLAYBOOK.md and follow it step by step. Ask me before you create anything.

Claude makes a private copy of this repository in your GitHub account, helps you create a new Cloudflare account (sign in with GitHub, so there is only one login), sets up the database, login and deploy, asks you about your household, and fills in your plan. Banking is optional: without it you answer a few questions about income and spending and the forecast runs on those. You give Claude temporary access to the new Cloudflare account through a token that you create and delete yourself. The steps are in [docs/claude-setup/PLAYBOOK.md](docs/claude-setup/PLAYBOOK.md). The app is built for UK households.

### Or from your browser, with nothing installed

This uses [Claude Code on the web](https://claude.ai/code), which needs a paid Claude plan. It is less tested than the route above, and the buttons on screen may be worded a little differently from the names below. Allow about 30 minutes. You do the first four steps yourself, and Claude does the rest.

You will need a GitHub account and a Claude plan that includes Claude Code. Cloudflare is free to join, and the app runs on its paid Workers plan (about $5 a month), which Claude will tell you about before it matters.

**Step 1: Make your own copy of the code**

1. Make sure you are signed in to GitHub, then open this page: github.com/guyf/financial-planner.
2. Near the top right, click the green **Use this template** button, then **Create a new repository**.
3. Give it any name you like, for example `my-planner`.
4. Choose **Private**. This matters: it keeps your copy visible only to you.
5. Click **Create repository**. You now have your own copy, and everything from here happens in that copy.

**Step 2: Create your Cloudflare account**

Cloudflare is the service that will host your planner. It must be a new account, so it holds nothing else of yours.

1. Go to dash.cloudflare.com/sign-up.
2. Click **Continue with GitHub** and approve it. That way your GitHub login is the only one you need to remember.
3. If Cloudflare asks you to confirm your email, or to set a password as well, do so.
4. If it asks what you want to build, or offers a free or paid plan, choose the free plan for now.

**Step 3: Create a temporary key for Claude**

This key lets Claude set up your new Cloudflare account for you. It stops working after 7 days, and you delete it when you finish. Treat it like a password: never paste it into a chat, only into the box in step 4.

1. In Cloudflare, click the person icon at the top right, then **My Profile**.
2. In the left-hand menu, click **API Tokens**, then **Create Token**.
3. Next to **Custom token**, click **Get started**.
4. Name it `planner setup`.
5. Under **Permissions**, add one row for each line below. Each row has three boxes: pick **Account** in the first, the name in the second, and the level in the third.

   | Second box | Third box |
   |---|---|
   | Workers Scripts | Edit |
   | Workers Builds Configuration | Edit |
   | D1 | Edit |
   | Access: Apps and Policies | Edit |
   | Access: Organizations, Identity Providers, and Groups | Edit |
   | Account Settings | Read |

6. Under **Account Resources**, choose **Include**, then your new account.
7. Under **TTL**, set the end date to 7 days from today.
8. Click **Continue to summary**, then **Create Token**.
9. Cloudflare shows the key once. Click **Copy** and keep this page open until you have finished step 4. If you lose it, you can make another.

**Step 4: Set up a private workspace for Claude**

1. Go to claude.ai/code and sign in. Connect your GitHub account when asked, and allow it to see the repository you made in step 1.
2. Find the environment menu (it is usually next to the box where you type a task, and starts as "Default"). Choose **Add environment**.
3. Name it `planner setup`. It must be yours alone: anything you save in an environment can be seen by everyone who uses it, so never share this one.
4. Set **Network access** to **Limited**. In the list of allowed domains, add `api.cloudflare.com`.
5. In **Environment variables**, add one line, exactly like this, pasting your key after the equals sign:

   `CLOUDFLARE_API_TOKEN=` *(paste the key you copied)*

6. Save the environment.

**Step 5: Start the setup**

1. Still at claude.ai/code, choose the repository you made in step 1 and the `planner setup` environment.
2. Paste this into the box and send it:

   *Set this up for me. Follow docs/claude-setup/PLAYBOOK.md and ask me before you create anything.*

3. Claude will ask whether you want to link a bank, whether you have investment statements, and whether to include your children. It then asks about your household and builds your planner. Answer in plain words. It asks before it creates anything.
4. At one point, Cloudflare asks you to approve its link to your GitHub repository. Claude will tell you when, and you click the buttons yourself.

**When it says it is finished**

1. In Cloudflare, go to My Profile, then API Tokens, and delete `planner setup`.
2. In claude.ai/code, open the `planner setup` environment and delete the `CLOUDFLARE_API_TOKEN` line, or delete the whole environment.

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
