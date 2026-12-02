# Financial Planner

A self-hosted household finance app that runs entirely on Cloudflare: one Worker, one D1 database, and Cloudflare Access for login.

**Status: early rebuild.** The Dashboard, Expenditure, Investments and Planning pages work, with categorisation, statement uploads and bank sync. Bank sync has been tested against a stand-in, not yet a real bank.

## Set it up with Claude Code on the web

You make your own copy of this repository in your GitHub account (we recommend a private one), and Claude helps you create a new Cloudflare account (sign in with GitHub, so there is only one login), sets up the database, login and deploy, asks you about your household, and fills in your plan. Nothing is installed on your computer. Banking is optional: without it you answer a few questions about income and spending and the forecast runs on those. You give Claude temporary access to the new Cloudflare account through a token that you create and delete yourself. The steps Claude follows are in [docs/claude-setup/PLAYBOOK.md](docs/claude-setup/PLAYBOOK.md). The app is built for UK households.

This uses [Claude Code on the web](https://claude.ai/code), which needs a paid Claude plan. It is new and lightly tested, and the buttons on screen may be worded a little differently from the names below. Allow about 30 minutes. You do the first four steps yourself, and Claude does the rest.

You will need a GitHub account and a Claude plan that includes Claude Code. Cloudflare is free to join, and the app runs on its paid Workers plan (about $5 a month), which Claude will tell you about before it matters.

**Step 1: Make your own copy of the code**

1. Make sure you are signed in to GitHub, then open this page: github.com/guyf/financial-planner.
2. Near the top right, click the green **Use this template** button, then **Create a new repository**.
3. Give it any name you like, for example `my-planner`.
4. Choose **Private** or **Public** (see the box below). We recommend **Private**.
5. Click **Create repository**. You now have your own copy, and everything from here happens in that copy.

**Private or public? What is the risk?**

Your copy of the code contains no keys, passwords or financial data. Your answers and figures are stored in your Cloudflare database, behind your login, and the secrets are stored in Cloudflare. So a public copy does not expose your finances. What it changes is the cost of a mistake.

| | Private (recommended) | Public |
|---|---|---|
| Who can see the code | Only you, and anyone you invite | Everyone on the internet |
| Extra step to let Claude in | Yes: install the Claude GitHub app (step 4) | None |
| What strangers could learn | Nothing | Your GitHub username, your Worker's name and your database ID (the database ID is an identifier, not a password: it does nothing without a Cloudflare key), plus anything ever saved into the code or its history |
| If something personal is saved by mistake | You can delete it quietly | It is visible at once. Automated scrapers read new public repositories within minutes. Deleting it later does not remove it from history, copies or forks |

The mistakes to worry about are: Claude or you committing a file with real names, account numbers, balances or an API key; a commit message that mentions household details; or a statement or export dropped into the folder. The protection against this is a scan that runs before each commit, and the folder that holds your answers is excluded from git. But Claude works in a temporary computer, so your personal word list (the extra check for your own names and account numbers) cannot be kept there, and the scan only catches common secret formats, not your name or a balance. **Nothing in a public repository can be taken back**, so only choose Public if you are comfortable with that, and never put any personal file in the repository.

If you are unsure, choose Private. You can switch a repository between private and public later in GitHub (Settings → General → Danger Zone), but making it public later does not hide anything you have already saved into it. If you switch to private after you have connected Claude, you will have to do the app step in step 4 as well.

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
3. Lower down is a list called **Policies**, with ready-made templates such as "Edit zone DNS". Ignore those and click **Start from scratch** (it carries a black **Custom** label). A small menu appears with three choices: **Start with an Account policy**, **Start with a Zone policy** and **Start with a User policy**. Choose **Start with an Account policy**, because everything we need belongs to your account.
4. Give the token a name such as `planner setup`.
5. You are now in a box titled **Edit Account policy**. At the top are two dropdowns, **Include** and **All accounts**. Leave them as they are: because this is a brand-new account that holds nothing else, "All accounts" means only your account.
6. Below is a box called **Search for permission groups…**, and a list of categories (Developer Platform, Cloudflare One / Zero Trust, Account & Billing and so on). Click the search box and type the name of each permission in the table below, one at a time. When it appears, tick it and set its level (**Edit** or **Read**) as shown. You can also open a category with the arrow beside it and look inside: the Workers and D1 permissions are normally under **Developer Platform**, the two Access ones under **Cloudflare One / Zero Trust**, and Account Settings under **Account & Billing**.

   | Permission | Level |
   |---|---|
   | Workers Scripts | Edit |
   | Workers Builds Configuration | Edit |
   | D1 | Edit |
   | Access: Apps and Policies | Edit |
   | Access: Organizations, Identity Providers, and Groups | Edit |
   | Account Settings | Read |

   The number on the right of each category (for example 0/64) counts how many you have ticked there. When you have finished, the numbers should add up to 6 in total (Cloudflare may group some together, so a slightly different total is fine as long as all six are ticked). Do not click **Add new policy**: one policy is enough.
7. Under **TTL**, set the end date to 7 days from today.
8. Click **Continue to summary**, then **Create Token**.
9. Cloudflare shows the key once. Click **Copy** and keep this page open until you have finished step 4. If you lose it, you can make another.

**Step 4: Set up a private workspace for Claude**

Claude works in a temporary computer in the cloud, and this step is where you give that computer your key. It is the fiddliest step, so take it slowly.

1. Go to claude.ai/code and sign in. If it asks, connect your GitHub account and approve it.
   - **If you chose Public in step 1, skip this bullet and the next one.** Connecting GitHub is enough.
   - **Private repositories need one more thing.** Connecting GitHub only lets Claude see public repositories. For a private one, you must also install the **Claude GitHub app** on your GitHub account. Open github.com/apps/claude/installations/new, choose your own account (not an organisation), then under **Repository access** choose **Only select repositories** and add the repository you made in step 1. Click **Install** (or **Save** if it is already installed).
   - A sign that this is missing: GitHub's **Settings → Applications** shows Claude under **Authorized** apps but not under **Installed** apps. Only installed apps have a **Configure** button, so installing is the fix.
   - Go back to claude.ai/code and refresh the page. Your repository should now appear in the repository selector below the box where you type.
2. You are now on the screen for starting a new task. Look at the row of small controls directly **under the box where you type**. The first one is the **environment** control. It may be labelled with a name such as "Default" or show a small cloud icon. Click it.
3. A menu opens. At the very bottom, click **New environment**. A form opens.
4. If the form has a name box, call it `planner setup`.
5. Find **Network access**. It has three choices: None, Limited and Full. Choose **Limited** (it is usually already selected). Underneath is a box called **Allowed domains**. Type `api.cloudflare.com` in it, on a line of its own. This lets Claude talk to Cloudflare and nothing else.
6. Find the row called **Environment variables** and click it. A text box opens. Type this on one line, then paste your key straight after the equals sign, with no spaces and no quotation marks:

   `CLOUDFLARE_API_TOKEN=` *(paste the key you copied in step 3)*

7. Click **Add environment** at the bottom of the form to save it.
8. Check the control under the message box now shows `planner setup` (or whatever the environment is called). If it still says another name, click it and pick yours.

Two things to know:

- **Keep this environment to yourself.** Anyone who can use an environment can read what is stored in it, so never share it.
- **You must choose the environment before you send your first message.** Once a task has started, the control disappears and you cannot swap to a different one. If you chose the wrong one, just start a new task. If you only need to correct the key, click the small arrow next to the task's title at the top of the screen and choose **Edit cloud environment**, then start a new task so it picks up the change.

**Step 5: Start the setup**

1. Go to claude.ai/code and start a new task. Choose the repository you made in step 1, and check the environment control (the one you used in step 4) says `planner setup`.
2. Paste this into the box and send it:

   *Set this up for me. Follow docs/claude-setup/PLAYBOOK.md and ask me before you create anything.*

3. Claude will ask whether you want to link a bank, whether you have investment statements, and whether to include your children. It then asks about your household and builds your planner. Answer in plain words. It asks before it creates anything.
4. Near the end, Claude asks you to connect Cloudflare to your GitHub copy, so that every future change updates your planner automatically. This is part of the setup, and it takes about five minutes. Claude gives you the clicks one at a time, and you do them yourself in your browser, including approving the Cloudflare app on GitHub. Setup is not finished until a change pushed to GitHub has produced a successful build in Cloudflare, and Claude will ask you to check that.

**When it says it is finished**

1. In Cloudflare, go to My Profile, then API Tokens, and delete `planner setup`.
2. In claude.ai/code, open the `planner setup` environment and delete the `CLOUDFLARE_API_TOKEN` line, or delete the whole environment.

## Deploy your own

See [docs/setup.md](docs/setup.md). You need a Cloudflare account on the Workers Paid plan.

## How it fits together

See [docs/architecture.md](docs/architecture.md).

## Privacy

This repository holds no secrets or personal data, and yours should not either. Secrets live in the Cloudflare dashboard, and your financial data lives in your own D1 database. A pre-commit hook (`scripts/scan.mjs`) checks for common secret formats. To also block your own names or account numbers, list them in `~/.config/financial-planner/denylist.txt`.
