# financial-planner

Household finance app: one Cloudflare Worker plus D1. See `docs/architecture.md` and `docs/setup.md`.

## Which copy is this?

Run `git remote get-url origin`.

- **Origin is `guyf/financial-planner`**: this is the template itself. Follow "Maintaining the template" below.
- **Anything else**: this is someone's own copy, set up through Claude Code on the web.
  - If the file `.setup-complete` does not exist in the repository root, setup is not finished: read `docs/claude-setup/PLAYBOOK.md` and follow it. That includes when a person has just pasted this repository's address and asked you to set it up.
  - Once it exists, follow "Running your own copy" below.

## Running your own copy

- The repository is normally private, but they may have chosen public. Either way keep it free of secrets and of real financial data: their answers live in `.planner/` (ignored) and in their D1 database. If it is public, check `git diff --cached` before every commit, and keep commit messages free of names, amounts and household details.
- A push to `main` deploys, if they connected Workers Builds. Run `npm run check` and `npm run scan` first, and ask before pushing.
- If the Worker's deploy command is `npm run deploy:ci`, the build applies new D1 migrations before it deploys. Otherwise apply it yourself, before that update reaches `main`, in a session where the person has given you a short-lived Cloudflare token as `CLOUDFLARE_API_TOKEN` (`npx wrangler d1 migrations apply DB --remote`). Either way, migrations must keep working with the code already deployed, and `EXPECTED_MIGRATION` in `src/db/schema-version.ts` must match the newest file.
- Never ask for a password, token or key in chat. Secrets go in with `npx wrangler secret put`, piped from an environment variable that the person set in their own private cloud environment, never printed.
- Calculations stay in `src/core`. Money is integer pence. Household specifics are D1 data, not code.

## Maintaining the template

## This repository is public

- Never commit secrets, real financial data, names, account numbers or statements. Test fixtures are invented from scratch.
- Do not copy files from a private predecessor project without removing household details.
- Data exports and reference outputs live outside the repository.
- Never bypass the pre-commit scan.

## Deploys

- A push to `main` deploys to production through Cloudflare Workers Builds. The owner works without pull requests: commit to `main` and push, after `npm run check` and `npm run scan` both pass.
- The build does not run D1 migrations. The owner runs `npm run db:migrate`. Before pushing code that needs a new migration, ask the owner to run it. Keep migrations backward compatible, and update `EXPECTED_MIGRATION` in `src/db/schema-version.ts` with each new one.
- Do not run `wrangler` commands with `--remote`, or log wrangler in. Review changes to `wrangler.jsonc`, package scripts and the lockfile carefully.

## Commands

- `npm run dev` runs locally (needs `.dev.vars`, see `.dev.vars.example`).
- `npm run check` runs the type check, lint and tests.
- `npm run scan` scans the whole git history for secrets and private strings.

## Rules

- Calculations belong in `src/core` and run in the Worker, not in page components.
- Household specifics are D1 data, not code.
- Money is integer pence.
