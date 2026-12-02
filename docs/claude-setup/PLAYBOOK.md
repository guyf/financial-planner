# Setup playbook for Claude Code

You are helping a person build **their own private copy** of this household finance planner, running on their own Cloudflare account. Follow this file in order. The person is not necessarily technical: explain each step in a sentence, say what you are about to create, and wait for a clear yes before anything that creates, spends or sends. Keep a running record in `.planner/progress.md` (ignored by git) so you can resume if the session ends.

You are not a licensed financial adviser. The forecast is a planning aid built on assumptions the person chooses. Say so once, early, and do not tell them what to invest in.

## Rules for you

1. **The person's secrets never go through the chat or into the repository.** Never ask them to paste a token, key or password. Never print one. Never write one into a file inside the repository. Use the token file in step 4 and `printf ... | wrangler secret put` for Worker secrets.
2. **Nothing personal is committed.** Their answers live in `.planner/` (git ignores it) and in their D1 database. The pre-commit scan stays on. Never bypass it.
3. **Ask before each outward action**: creating the GitHub repository, creating Cloudflare resources, setting secrets, deploying, creating the Access login. Say what it is and what it costs.
4. **Least surprise.** Create only the things listed here. List everything you created at the end, with how to remove each.
5. If something is refused or fails, say what happened and why in plain words. Do not widen permissions or retry in a loop without telling them.
6. Cloudflare's dashboard and API change. Where a step says "check the current docs", do, using the Cloudflare documentation, before acting.

## Two routes

**Local terminal** (the default, described below): Claude Code runs on the person's computer. Node, git and `gh` are needed.

**Claude Code on the web**: Claude works in a cloud sandbox and nothing is installed on their computer. Everything below applies, except for the differences in [Route: Claude Code on the web](#route-claude-code-on-the-web) at the end. Check which route you are on early: the web route has no `~/.config` files that persist, no local `gh`, and its token arrives as an environment variable.

Either way, **resume by looking at what exists** (the GitHub repository, `wrangler d1 list`, the Workers list), not by trusting a notes file. A sandbox can be thrown away and `.planner/` is not kept anywhere else.

## 0. Check this is the right place

- This app is **UK-specific**: ISAs, SIPPs, Junior ISAs, UK tax years and allowances, GBP, and a UK bank connection (TrueLayer). Ask where they live. If they are not in the UK, tell them what would need rewriting (the tax rules in `src/core/forecast`) and ask whether to go on.
- Check the tools: `node --version` (22.18 or newer), `git --version`, `gh auth status`. Help them install or log in to anything missing (`gh auth login` is run by them in a terminal).

## 1. Make their private copy

This repository is a GitHub template. Ask for a name (default `financial-planner`) and run, from the folder where they want it:

```bash
gh repo create <name> --private --template guyf/financial-planner --clone
```

Then `cd <name>`, run `npm install`, and carry on from here, reading this file in the new copy. Their copy is private with a fresh history. To pick up later improvements from the original, they can add it as a second remote and merge; the histories are unrelated, so expect to resolve conflicts by hand.

## 2. Cloudflare account

Ask them to create a **new** Cloudflare account for this, at dash.cloudflare.com, choosing **Continue with GitHub** so they have only one login to remember. (Cloudflare supports signing in with GitHub for accounts with a verified email. If the GitHub button is not offered, any sign-up works.)

Plans: try the free plan first. Only if a deploy says a paid plan is needed (for example for Workflows), ask them to upgrade to Workers Paid, which is about $5 a month, and tell them that is what you are asking for before they do it.

Cloudflare Zero Trust (the login in front of the app) needs a one-time setup: dashboard → Zero Trust → choose a team name → the Free plan. It may ask for a card at $0.

## 3. Choose where the app will live

The default is the free `workers.dev` address. A custom domain is optional and is added in the dashboard later. Do not ask them to buy one.

## 4. Give Claude access to the account

The person chose to give you full access to this new account, and can withdraw it afterwards. Use a token, never their password.

Tell them: signing in with GitHub gives the account no password, and Cloudflare may ask them to set one before creating an API token. That is expected.

1. In the dashboard: My Profile → API Tokens → Create Token → Custom token, account resources "All accounts" (or this account). It must be a **user** token (My Profile), not an account-owned one, because Cloudflare's Workers Builds API refuses account-owned tokens. Give every permission this setup needs at **Edit** level: Workers Scripts, Workers Builds Configuration, D1, Access: Apps and Policies, Access: Organizations, Identity Providers and Groups, plus Account Settings **Read** and Workers Scripts **Read**. If a later step is refused, widen the token rather than guessing. Set an **expiry of 7 days**.
2. Store it in a file only they can read. They run this in their own terminal, so you never see the value (the prompt hides what they paste):

   ```bash
   mkdir -p ~/.config/planner-setup && chmod 700 ~/.config/planner-setup
   read -rs -p "Paste the token, then press Return: " T && printf %s "$T" > ~/.config/planner-setup/cloudflare-token && chmod 600 ~/.config/planner-setup/cloudflare-token && unset T
   ```

3. You use it only like this, so the value is never printed:

   ```bash
   CLOUDFLARE_API_TOKEN="$(cat ~/.config/planner-setup/cloudflare-token)" npx wrangler whoami
   ```

   `wrangler whoami` shows the account name and ID. If there is more than one account, ask which, and add `CLOUDFLARE_ACCOUNT_ID=<id>` to each command. The ID is not secret.

Do not run `wrangler login` or write the token anywhere else.

## 5. Create the database and make the app yours

**First check the account is new.** List its Workers and D1 databases (`wrangler d1 list`, and the Workers list in the dashboard or API). If it already holds a Worker or database, especially one called `financial-planner`, **stop and tell the person**. Deploying with the same name would overwrite an existing app, and the token you hold can change everything in the account. Carry on only in an empty account, or after they have chosen different names and confirmed that nothing existing is touched.

With your permission, then:

1. Create the database: `wrangler d1 create financial-planner` (with the token as above). It prints a `database_id`.
2. Put that ID in `wrangler.jsonc` (`d1_databases[0].database_id`). It is not a secret. Keep `"name": "financial-planner"` unless they chose a different Worker name, in which case change `name` and the workflow's name consistently.
3. Apply the tables: `wrangler d1 migrations apply DB --remote`.
4. Deploy once to create the Worker: `npm run build && wrangler deploy`. Note the `workers.dev` address it prints. Until the login is set up in step 6 the app refuses every request, on purpose.

## 6. Login

The Access policy is the only list of who may use the app, and anyone allowed in sees all the data. Ask for the email addresses to allow (just theirs, plus a partner's if wanted). Never allow "everyone".

1. Create a self-hosted Access application covering the Worker's hostname, with an Allow policy for exactly those emails. Check the current Cloudflare docs for the Access API (`/accounts/<id>/access/apps`) and for protecting a Worker's `workers.dev` address, and do it through the API with the token. If that fails, walk them through the dashboard instead.
2. You need two values: the **team domain** (`https://<team>.cloudflareaccess.com`, including `https://`) and the application's **AUD** tag.
3. Set them as Worker secrets without printing them:

   ```bash
   printf %s "<team domain>" | CLOUDFLARE_API_TOKEN="$(cat ~/.config/planner-setup/cloudflare-token)" npx wrangler secret put ACCESS_TEAM_DOMAIN
   printf %s "<aud tag>" | CLOUDFLARE_API_TOKEN="$(cat ~/.config/planner-setup/cloudflare-token)" npx wrangler secret put ACCESS_AUD
   ```

   These are not secret values, so it is fine for you to handle them. Use `wrangler secret put`, not the dashboard's Variables page: values typed there did not reach the Worker in testing.
4. Ask the person to open the app address and sign in. Fixes for the common failures: "Login is not configured" means a secret is missing or empty; "Could not verify the token's signature" means `ACCESS_TEAM_DOMAIN` is wrong (it must start `https://` and have no path); a redirect to a misspelled hostname means the Access application's hostname has a typo.

## 7. Questions, then their data

Read [INTERVIEW.md](INTERVIEW.md) and ask the person the questions in it, a few at a time. Write the answers to `.planner/profile.json`.

Then:

```bash
npm run setup:profile -- --profile .planner/profile.json --out .planner/profile.sql
```

Show them a plain summary of what it will set (budgets, accounts, pensions, assumptions), and fix anything they correct. With their yes, load it into the live database:

```bash
CLOUDFLARE_API_TOKEN="$(cat ~/.config/planner-setup/cloudflare-token)" npx wrangler d1 execute DB --remote --file .planner/profile.sql
```

It only works on an empty database; running it twice fails on the first duplicate. Later changes are made through the app or by asking you.

## 8. Bank connection (optional)

Ask whether they want to connect a bank. If not, skip this: the dashboard and forecast use the monthly budgets from step 7. If yes, follow steps 5 and 6 of [../setup.md](../setup.md): a free TrueLayer application, then the secrets `TL_CLIENT_ID`, `TL_CLIENT_SECRET` and `TOKEN_ENCRYPTION_KEY` (generate that one with `openssl rand -base64 32` and pipe it straight into `wrangler secret put`; tell them to keep a copy in their password manager, because losing it means reconnecting the bank). The person signs in at their bank themselves.

Automatic categorisation of bank transactions uses the Claude API and needs an `ANTHROPIC_API_KEY` secret. It is optional. If they want it, they create the key in the Claude Console and put it into the token-style hidden prompt, as in step 4, and you pipe the file into `wrangler secret put`. Tell them what is sent: transaction details, category names, their notes.

## 9. Deploy by pushing to GitHub

So that each push deploys, they connect the repository to the Worker in the Cloudflare dashboard (Workers & Pages → the Worker → Settings → Builds → Connect). This needs them to approve the Cloudflare GitHub app in their browser, so you cannot do it for them. The Worker's name in the dashboard must equal `name` in `wrangler.jsonc`, or the build fails. Settings:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Build command | `npm run check && npm run build` |
| Deploy command | `npm run deploy:ci` |
| Non-production branch builds | Off |

`deploy:ci` applies any new database migrations and then deploys. The build stops at `check` first, so a failing change never touches the database. Migrations are written to work with the code already deployed, so running them first is safe.

The build uses its own token, which Cloudflare creates, and by default it has no D1 permission. Cloudflare's pages do not say how to add one, or whether `wrangler d1` inside a build uses that token, so **test it**: the person opens My Profile → API Tokens, finds the token the build uses (look for the one Cloudflare created for Workers Builds), and adds **D1: Edit**. Then push a small change and read the build log. A migration step that reports "nothing to apply" and a successful deploy means it works. If the log shows a permission or authentication error, set the deploy command back to `npx wrangler deploy` and tell the person they must run `npm run db:migrate` themselves when an update adds a migration (for that they need a short-lived token again, as in step 4).

Then commit their changes (`wrangler.jsonc` with their database ID) and push to `main`. Run `npm run check` and `npm run scan` first. If your session can only push to a branch, open a pull request and ask the person to merge it in GitHub; merging deploys.

Before the first commit, set up their private denylist so the scan catches their own details: create `~/.config/financial-planner/denylist.txt` with their names, provider names and any account-number fragments, one per line, and never commit it.

## 10. Finish and clean up

1. Tell them what exists: the GitHub repository, the Cloudflare Worker, D1 database, Access application and the secrets by name.
2. **Withdraw your access**: they delete the API token in the dashboard (My Profile → API Tokens), and you delete the file (`rm ~/.config/planner-setup/cloudflare-token`). Offer to do the file now and remind them of the dashboard step.
3. Create an empty file `.setup-complete` in the repository root, and commit and push it. It holds nothing personal. `CLAUDE.md` then stops sending future sessions to this playbook and applies the day-to-day rules instead. `.planner/` stays uncommitted.
4. Give them the address and a short tour: Dashboard, Expenditure, Investments, Planning. Explain which numbers come from their answers, which assume things, and that uploading investment statements or connecting a bank replaces estimates with real figures.

## Route: Claude Code on the web

Cloudflare's and Anthropic's pages describe how this works; check them if something differs. What changes:

**Before the session (the person does this, following the README):** create the Cloudflare account, create the token as in step 4, then create a **new private cloud environment** that only they use, with network access set to **Limited** plus the allowed domain `api.cloudflare.com` (or Full, if the person prefers one setting over a list), and the environment variable `CLOUDFLARE_API_TOKEN`. They set this up before starting, because changing an environment mid-way may need a new session and a new session starts from a fresh clone.

**The token is the one weak point.** Anthropic's page warns that anyone who uses an environment can read its variables and says not to keep secrets there. Its "network secret" feature, which attaches a key to requests for named hosts without exposing it to the session, is safer, but `wrangler` expects the token in an environment variable, so it may not work with it. Tell the person plainly: the token will be visible to this session, the environment must be one nobody else uses, and the token expires in 7 days and is deleted at the end. Do not print it.

**Differences from the local route:**
- Step 0: skip the Node, `git` and `gh` checks. Check `npx wrangler whoami` instead. If it fails on the network, say which domain was refused and ask the person to add it in the environment's network settings.
- Step 1: the person has already made their copy with "Use this template" on GitHub (private) and opened it. Check that `git remote get-url origin` is theirs and that the repository is private (`gh repo view --json visibility` if `gh` is there; otherwise ask).
- Step 4: the token file and `~/.config` do not exist. The token is already in `CLOUDFLARE_API_TOKEN`; use `npx wrangler ...` directly and never print the variable. At the end the person removes the environment variable (or deletes the environment) as well as the Cloudflare token.
- Step 9: the denylist cannot persist, so skip it. The scan still checks for secrets. Pushes may go to a branch, not `main`: see the note in step 9. A fresh clone is made for every session, so commit `.setup-complete` and anything else that should last.
- Step 7: `.planner/profile.json` exists only in this sandbox. That is fine, because the data is loaded into Cloudflare in the same session.
