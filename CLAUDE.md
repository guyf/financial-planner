# financial-planner

Household finance app: one Cloudflare Worker plus D1. See `docs/architecture.md` and `docs/setup.md`.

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
