# Architecture

One Cloudflare Worker, `financial-planner`, with one D1 database.

| Part | Job | Status |
|---|---|---|
| Static assets | React UI | Dashboard, Investments and Planning pages |
| `fetch` (Hono) | Login check on every request, and the API under `/api` | Dashboard, forecast and events |
| `scheduled` | Daily bank sync at 06:00 London time | Planned |
| Workflow | Bank sync, transfer matching and categorisation in batches | Planned |
| D1 | All data and settings | In use |

`wrangler.jsonc` is the definition of the project: it declares every binding the Worker has.

## Code layout

| Folder | Contents |
|---|---|
| `src/web` | React UI: display and input only |
| `src/worker` | HTTP routes, login, and later workflows and integrations |
| `src/core` | Pure domain logic: forecast, spending and investments. See [calculations](calculations.md). It may not import the other folders |
| `src/db` | Database queries |
| `shared` | API contracts used by both the UI and the Worker |
| `tools` | Run by hand, never deployed: [export and import](importing.md) |
| `migrations` | D1 schema |

## Design rules

- Calculations run in the Worker. Pages receive data that is ready to display.
- Anything specific to one household (people, accounts, categories, rules) is data in D1, not code.
- Money is stored as integer pence.
- The Access policy decides who may sign in. The Worker checks that each request carries a valid token from that Access application.
- Login fails closed: a Worker with missing Access settings refuses every request.
- API errors returned to the browser carry no internal detail.

## Statement parsers

Investment statement PDFs are read in the Worker and shown for checking before anything is saved. The files are not kept. Each provider's layout has a parser in `src/core/parsers`, which works on plain page text. To add one, write a parser and list it in `src/core/parsers/index.ts`. The parsers included are examples for particular UK providers; their layouts can change without notice.

Parsers hold no account numbers or names. A layout that names portfolios without numbering them uses the `statement_aliases` setting.

