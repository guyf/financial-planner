# Setting up your own planner

Do these in order. All secrets are typed into the Cloudflare dashboard, never into a file in this repository.

## 1. Create the database

Dashboard → Storage & Databases → D1 → Create database, named `financial-planner`.

Put its ID in `database_id` in `wrangler.jsonc` and commit it. The ID is not a secret.

## 2. Link the GitHub repository

The repository needs its code on `main` first.

1. Dashboard → Workers & Pages → Create application → Import a repository.
2. When GitHub asks, give the **Cloudflare Workers and Pages** app access to this repository only. If the app is already installed, add the repository under GitHub → Settings → Applications → Configure.
3. Use these settings:

| Setting | Value |
|---|---|
| Project name | `financial-planner` (must match `name` in `wrangler.jsonc`) |
| Production branch | `main` |
| Root directory | the repository root |
| Build command | `npm run check && npm run build` |
| Deploy command | `npx wrangler deploy`, or `npm run deploy:ci` to apply new migrations first (the build token then needs D1 Edit permission) |
| Builds for non-production branches | Off |

After this, every push to `main` deploys. No GitHub Actions are involved. Until step 3 is done, the deployed app refuses every request.

## 3. Turn on login

1. Open the Worker → Settings → Domains & Routes, and enable Cloudflare Access for the `workers.dev` address. Attach a policy that allows only your own email addresses. **This policy is the only list of who can use the app:** anyone it lets in can see all your data, so never allow "Everyone".
2. Note your team domain (`https://<team>.cloudflareaccess.com`) and the application's Audience (AUD) tag.
3. Under the Worker → Settings → Variables and Secrets, add these as **secrets**:

| Name | Value |
|---|---|
| `ACCESS_TEAM_DOMAIN` | Your team domain, starting `https://` |
| `ACCESS_AUD` | The AUD tag |

For a custom domain, add it in the dashboard and make sure the Access application covers it. After your next deploy, check that the domain is still attached.

## 4. Create the tables

Database changes are **not** applied by the build. Giving the build that permission would let anything it runs edit every D1 database in your account. Run migrations yourself:

```bash
npx wrangler login
```

```bash
npm run db:migrate
```

```bash
npx wrangler logout
```

When a change adds a migration, run it before that code reaches `main`. Migrations must keep working with the code already deployed. The home page says if the database needs migrating.

## 5. Turn on categorisation (optional)

Create an API key in the Claude Console and add it to the Worker as a secret named `ANTHROPIC_API_KEY`. Without it everything else works, and categorisation is off.

Transaction details, any matched Amazon item names, your category names, your notes and recent examples are sent to the Claude API. The model is `claude-haiku-4-5-20251001`; a different one can be set with the `llm_model` setting. Rules specific to your household go in the `categorisation_notes` setting.

## 6. Turn on bank sync (optional)

Bank data comes through [TrueLayer](https://console.truelayer.com)'s Data API.

1. Create a TrueLayer application. Add `https://<your app's address>/callback` as a redirect URI.
2. Make an encryption key for the bank tokens:

   ```bash
   openssl rand -base64 32
   ```

3. Add three secrets to the Worker: `TL_CLIENT_ID`, `TL_CLIENT_SECRET` and `TOKEN_ENCRYPTION_KEY` (the key you just made). Keep a copy of the key somewhere safe. If it changes, you must reconnect your bank.
4. In the app, open Expenditure, choose **Connect bank**, sign in, and match the accounts.

The bank's permission lasts 90 days; the app warns you before it runs out. Once a bank is connected, a sync runs every day at 06:00 UK time. If you set `ANTHROPIC_API_KEY`, new transactions are categorised as part of the sync.

If a secret you add in the dashboard does not reach the app, set it with Wrangler instead: `npx wrangler secret put NAME`.

## Optional: limit what an AI assistant can reach

Cloudflare API tokens can be limited to named Workers, but D1 permissions apply to the whole account. To let an assistant inspect this Worker and nothing else:

1. Manage Account → Account API Tokens → Create a token.
2. Give it read-only Worker roles, scoped to **Specified Workers** → `financial-planner`.
3. Give it **no D1 permission**, and no edit role. A token that can deploy a Worker can bind any D1 database in the account to it.
4. Cloudflare's MCP server (`https://mcp.cloudflare.com/mcp`) accepts the token as a bearer token. For account tokens it also needs Account Settings read.
5. Disconnect any other Cloudflare login the assistant has, including `wrangler login`. Otherwise this limit does nothing.
6. Test it: listing D1 databases and reading a different Worker should both be refused.
