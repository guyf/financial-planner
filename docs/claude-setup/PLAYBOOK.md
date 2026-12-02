# Setup playbook for Claude Code on the web

You are helping a person build **their own private copy** of this household finance planner, running on their own Cloudflare account. Follow this file in order. The person is not necessarily technical: explain each step in a sentence, say what you are about to create, and wait for a clear yes before anything that creates, spends or sends. Keep a running record in `.planner/progress.md` (ignored by git) so you can resume if the session ends. A new session starts from a fresh clone, so that file may be gone: resume by looking at what exists (below).

You are not a licensed financial adviser. The forecast is a planning aid built on assumptions the person chooses. Say so once, early, and do not tell them what to invest in.

## Rules for you

1. **The person's secrets never go through the chat or into the repository.** Never ask them to paste a token, key or password. Never print one. Never write one into a file inside the repository. The Cloudflare token arrives as the environment variable `CLOUDFLARE_API_TOKEN`: use it, never print it. Put Worker secrets in with `printf ... | npx wrangler secret put`.
2. **Nothing personal is committed.** Their answers live in `.planner/` (git ignores it) and in their D1 database. The pre-commit scan stays on. Never bypass it.
3. **Ask before each outward action**: creating the GitHub repository, creating Cloudflare resources, setting secrets, deploying, creating the Access login. Say what it is and what it costs.
4. **Least surprise.** Create only the things listed here. List everything you created at the end, with how to remove each.
5. If something is refused or fails, say what happened and why in plain words. Do not widen permissions or retry in a loop without telling them.
6. Cloudflare's dashboard and API change. Where a step says "check the current docs", do, using the Cloudflare documentation, before acting.

## Where you are running

You are in **Claude Code on the web**: a cloud sandbox, with nothing installed on the person's computer. The person has already, following the README: made their copy of the repository from the template (private, or public by their informed choice), created a Cloudflare account, created the API token (step 4), and made a **new private cloud environment** that only they use, with network access **Limited** plus the allowed domain `api.cloudflare.com`, and the environment variable `CLOUDFLARE_API_TOKEN`. They set this up before starting because changing an environment mid-way may need a new session.

**The token is the one weak point.** Anthropic's page warns that anyone who uses an environment can read its variables and says not to keep secrets there. Its "network secret" feature, which attaches a key to requests for named hosts without exposing it to the session, is safer, but `wrangler` expects the token in an environment variable, so it may not work with it. Tell the person plainly: the token will be visible to this session, the environment must be one nobody else uses, and the token expires in 7 days and is deleted at the end. Do not print it.

**Resume by looking at what exists** (the GitHub repository, `npx wrangler d1 list`, the Workers list), not by trusting a notes file. Every session is a fresh clone, so commit anything that should last, such as `.setup-complete`.

## 0. Check this is the right place

- This app is **UK-specific**: ISAs, SIPPs, Junior ISAs, UK tax years and allowances, GBP, and a UK bank connection (TrueLayer). Ask where they live. If they are not in the UK, tell them what would need rewriting (the tax rules in `src/core/forecast`) and ask whether to go on.
- Check the connection to Cloudflare: `npx wrangler whoami`. If it fails on the network, say which domain was refused and ask the person to add it in the environment's network settings (a change may need a new session).

## 1. Check their copy

The person made their copy with "Use this template" on GitHub (private) and opened a session on it. Check that `git remote get-url origin` is theirs, not `guyf/financial-planner`, and whether it is private or public (`gh repo view --json visibility` if `gh` is there; otherwise ask). Private is the default. If it is **public**, the README told them the risk and they chose it: say in a sentence that every commit is visible to the world, and ask once whether they want to switch to private first. If they keep it public, be stricter: commit only code, `wrangler.jsonc` and `.setup-complete`; write commit messages and the progress notes with no names, amounts or household details; never stage anything under `.planner/` or any statement or export; and run `git status` and `git diff --cached` before every commit and read the file list aloud to them. Run `npm install`.

To pick up later improvements from the original, they can add it as a second remote and merge; the histories are unrelated, so expect to resolve conflicts by hand.

## 2. Cloudflare account

They should already have a **new** Cloudflare account for this, created with **Continue with GitHub** so they have only one login to remember. Confirm it, and that it holds nothing else.

Plans: try the free plan first. Only if a deploy says a paid plan is needed (for example for Workflows), ask them to upgrade to Workers Paid, which is about $5 a month, and tell them that is what you are asking for before they do it.

Cloudflare Zero Trust (the login in front of the app) needs a one-time setup: dashboard → Zero Trust → choose a team name → the Free plan. It may ask for a card at $0.

## 3. Choose where the app will live

The default is the free `workers.dev` address. A custom domain is optional and is added in the dashboard later. Do not ask them to buy one.

## 4. Access to the account

The person chose to give you full access to this new account, and can withdraw it afterwards. You use a token, never their password.

The token is already in `CLOUDFLARE_API_TOKEN`. It should be a **user** token (My Profile), not an account-owned one, because Cloudflare's Workers Builds API refuses account-owned tokens, with these permissions at **Edit** level: Workers Scripts, Workers Builds Configuration, D1, Access: Apps and Policies, Access: Organizations, Identity Providers and Groups, plus Account Settings **Read**. It should expire in 7 days. If a later step is refused, tell them which permission is missing and ask them to widen the token and update the environment variable (a new session may be needed), rather than guessing.

Check it works, without printing it:

```bash
npx wrangler whoami
```

`wrangler whoami` shows the account name and ID. If there is more than one account, ask which, and add `CLOUDFLARE_ACCOUNT_ID=<id>` to each command. The ID is not secret.

Do not run `wrangler login` or write the token anywhere.

## 5. Create the database and make the app yours

**First check the account is new.** List its Workers and D1 databases (`wrangler d1 list`, and the Workers list in the dashboard or API). If it already holds a Worker or database, especially one called `financial-planner`, **stop and tell the person**. Deploying with the same name would overwrite an existing app, and the token you hold can change everything in the account. Carry on only in an empty account, or after they have chosen different names and confirmed that nothing existing is touched.

With your permission, then:

1. Create the database: `wrangler d1 create financial-planner` . It prints a `database_id`.
2. Put that ID in `wrangler.jsonc` (`d1_databases[0].database_id`). It is not a secret. Keep `"name": "financial-planner"` unless they chose a different Worker name, in which case change `name` and the workflow's name consistently.
3. Apply the tables: `wrangler d1 migrations apply DB --remote`.
4. Deploy once to create the Worker: `npm run build && wrangler deploy`. Note the `workers.dev` address it prints. Until the login is set up in step 6 the app refuses every request, on purpose.

## 6. Login

The Access policy is the only list of who may use the app, and anyone allowed in sees all the data. Ask for the email addresses to allow (just theirs, plus a partner's if wanted). Never allow "everyone".

1. Create a self-hosted Access application covering the Worker's hostname, with an Allow policy for exactly those emails. Check the current Cloudflare docs for the Access API (`/accounts/<id>/access/apps`) and for protecting a Worker's `workers.dev` address, and do it through the API with the token. If that fails, walk them through the dashboard instead.
2. You need two values: the **team domain** (`https://<team>.cloudflareaccess.com`, including `https://`) and the application's **AUD** tag.
3. Set them as Worker secrets without printing them:

   ```bash
   printf %s "<team domain>" | npx wrangler secret put ACCESS_TEAM_DOMAIN
   printf %s "<aud tag>" | npx wrangler secret put ACCESS_AUD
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
npx wrangler d1 execute DB --remote --file .planner/profile.sql
```

It only works on an empty database; running it twice fails on the first duplicate. `.planner/profile.json` exists only in this sandbox, which is fine because the data is loaded into Cloudflare in the same session. Later changes are made through the app or by asking you.

## 8. Bank connection (optional)

Ask whether they want to connect a bank. If not, skip this: the dashboard and forecast use the monthly budgets from step 7. If yes, follow steps 5 and 6 of [../setup.md](../setup.md): a free TrueLayer application, then the secrets `TL_CLIENT_ID` and `TL_CLIENT_SECRET`. The person never pastes these into the chat. They add them as environment variables in their private environment (a new session may be needed), you pipe each into `npx wrangler secret put` (`printf %s "$TL_CLIENT_SECRET" | npx wrangler secret put TL_CLIENT_SECRET`), and they delete the variables afterwards. Generate `TOKEN_ENCRYPTION_KEY` yourself with `openssl rand -base64 32` and pipe it straight into `wrangler secret put` without printing it. It then lives only in Cloudflare: if it is ever lost, they reconnect the bank. The person signs in at their bank themselves.

Automatic categorisation of bank transactions uses the Claude API and needs an `ANTHROPIC_API_KEY` secret. It is optional. If they want it, they create the key in the Claude Console, add it to their environment as above, and you pipe it into `wrangler secret put`. Tell them what is sent: transaction details, category names, their notes.

## 9. Deploy by pushing to GitHub

Setup is not finished until a push to `main` deploys the app by itself. This is part of the setup, not an extra. It needs the person's own clicks in their browser (approving Cloudflare's GitHub app), so you cannot do it for them: walk them through it one numbered step at a time, say what they should see after each click, and wait for them to say it worked before the next.

Tell them first, in a sentence: "From now on, every change saved to GitHub will update your live planner by itself. I need you to connect Cloudflare to your GitHub copy. It takes about five minutes."

**Check before they start:** the Worker was deployed once in step 5, and its name in `wrangler.jsonc` is the name that appears in the dashboard (the connection fails if they differ). Tell them the exact Worker name.

**Instructions to give the person** (adjust the wording to what they report seeing; Cloudflare changes its screens):

1. Open dash.cloudflare.com and sign in. In the left-hand menu click **Workers & Pages**.
2. Click the Worker called `<name>` in the list.
3. Click the **Settings** tab, then find **Builds** (a section on that page, or in a side list) and click **Connect** (it may say **Connect to Git**).
4. Choose **GitHub**. A GitHub page opens asking you to approve **Cloudflare Workers and Pages**. Choose your own account, then **Only select repositories**, pick your planner repository, and click **Install** (or **Save**). If GitHub asks for your password, that is GitHub, not Cloudflare: it is safe to enter.
5. Back in Cloudflare, choose your repository from the list.
6. Fill in the settings exactly as in the table below, then click **Save** (or **Connect**).
7. Tell me when it says it is connected.

| Setting | Value |
|---|---|
| Production branch | `main` |
| Build command | `npm run check && npm run build` |
| Deploy command | `npm run deploy:ci` |
| Non-production branch builds | Off |

`deploy:ci` applies any new database migrations and then deploys. The build stops at `check` first, so a failing change never touches the database. Migrations are written to work with the code already deployed, so running them first is safe.

**Let the build change the database.** The build uses its own token, which Cloudflare creates, and by default it has no D1 permission. Cloudflare's pages do not say how to add one, or whether `wrangler d1` inside a build uses that token, so test it. Give the person these instructions:

1. In Cloudflare click the person icon at the top right, then **My Profile**, then **API Tokens**.
2. Find the token Cloudflare created for builds (its name mentions Workers Builds, and it was created when you connected GitHub). Click **Edit** beside it.
3. Add the permission **D1** at level **Edit**, then **Continue to summary** and **Update Token**.

**Prove it works.** Commit their changes (`wrangler.jsonc` with their database ID), run `npm run check` and `npm run scan`, and push to `main`. Then ask the person to open the Worker in Cloudflare, click **Deployments** or **Builds**, and tell you whether the newest build says **Success** (it takes a minute or two). Read them the build log if it failed, in plain words.

- **Success:** deploy on push works. Carry on.
- **A permission or authentication error about D1:** set the deploy command back to `npx wrangler deploy` (in the same Builds settings) and tell them that a future update which adds a database change will need you to apply it in a session with a short-lived token, as in step 4. Deploy on push still works.
- **Any other failure:** fix the cause with them. Do not carry on to step 10 until a push has produced a successful build.

If your session can only push to a branch and not `main`, open a pull request and ask the person to merge it in GitHub (the green **Merge pull request** button): merging deploys. The private denylist cannot persist in a sandbox, so skip it; the scan still checks for secrets.

## 10. Finish and clean up

1. Tell them what exists: the GitHub repository, the Cloudflare Worker, D1 database, Access application and the secrets by name.
2. **Withdraw your access**: they delete the API token in the dashboard (My Profile → API Tokens), and delete the `CLOUDFLARE_API_TOKEN` variable, and any other secret they added, from their environment (or delete the whole environment). Remind them of both.
3. Create an empty file `.setup-complete` in the repository root, and commit and push it. It holds nothing personal. `CLAUDE.md` then stops sending future sessions to this playbook and applies the day-to-day rules instead. `.planner/` stays uncommitted.
4. Give them the address and a short tour: Dashboard, Expenditure, Investments, Planning. Explain which numbers come from their answers, which assume things, and that uploading investment statements or connecting a bank replaces estimates with real figures.
