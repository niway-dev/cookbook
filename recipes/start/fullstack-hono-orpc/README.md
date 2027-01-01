# Start a full-stack app on Hono and oRPC

> Status: Draft | Last verified: 2027-01-01 | Versions: Bun 1.5.0 (local), template packageManager bun@1.3.4, Node 24.21.0, Hono 4.12.3, oRPC 1.13.5, Better Auth 1.7.29, Vite 7.3.0, Wrangler 4.110.0

This recipe creates a web app and an API, both on Cloudflare Workers. The web app is TanStack Start. The API is Hono with an oRPC contract. The web app calls the API through its own origin, so the browser sees one site and the session cookie works without cross-site settings.

This is the default stack. The other start recipes in this folder reuse the foundations written here: [service-only-hono](../service-only-hono/README.md), [fullstack-elysia-eden](../fullstack-elysia-eden/README.md) and [fullstack-convex](../fullstack-convex/README.md).

## Problem

A new product needs a web front end, an API, sign-in and a database. Building those parts separately costs days, and each product then invents its own layout, env handling and deploy steps. The result is that every repository breaks in a different way.

Signals that a repository has it (or is about to):

- The web app fetches data straight from a database or a server function for API data: `grep -rln "drizzle-orm" apps/*/src` lists web files.
- The web app and the API disagree on names and types: `grep -rn "fetch(" apps/web*/src | grep -v "api-client"` lists hand-written calls.
- Local secrets live in files the tools ignore: `find apps -name ".dev.vars"` prints any file. It must print nothing.

## Applies when

- You want a web app and an API for one product, both on Cloudflare Workers.
- You use Bun and want one package manager for the whole repository.

## Does not apply when

- You need only a backend shared by several products, with no web app. Use [service-only-hono](../service-only-hono/README.md).
- You want realtime data pushed to the browser without writing an API. Use [fullstack-convex](../fullstack-convex/README.md).
- The product is a mobile app that talks to the same API. Start from this recipe: the mobile app uses the same oRPC client over HTTPS. The mobile wiring is not verified here.

## Analysis

- **Rejected: TanStack server functions as the data path.** They work for one web app, but a mobile app cannot call them. oRPC gives one contract that the web and the mobile app both call. Server functions stay for web-only cookie work such as a theme toggle.
- **Rejected: a separate web origin and API origin with CORS for the session.** Cross-site cookies need `SameSite=None; Secure` and CORS credentials on every route. The web Worker forwards `/api/auth/*` and `/api/v1/*` to the API Worker instead, so the browser sends same-origin requests.
- **Rejected: one Worker for web and API.** It would be simpler, but the API then cannot be deployed or reused without the web build. The service binding keeps them separate and still fast.
- **Trap: `.dev.vars` hides every `.env` file.** Wrangler reads `.dev.vars` in place of the `.env` files once it exists. Local values stay in `.env`. The template's `block-dev-vars` hook refuses the file.
- **Trap: the generated project fails its own format check.** Eight files are not formatted after `customize` (for example `apps/web-hono/src/routes/auth/login.tsx`). Step 2 runs the formatter before the first verify.
- **Trap: lint passes with warnings.** `bun run lint` exits 0 with two `no-empty-file` warnings on empty `index.ts` files. `verify` does not fail on them. Clear them when you add code to those packages.
- **Trap: a Worker cannot set headers on a request it received.** Request headers from a fetch call are immutable in Workers, so cloning a request and changing its headers throws. The proxy builds a new `Request` instead. This was not exercised in the verification run; it is the reason the proxy code is written that way.
- **Trap: `cloudflare:workers` breaks local dev when imported at the top of a file.** The service fetch loads it with a dynamic `await import()` inside try/catch. Keep that form.
- **Trap: deploy order.** Cloudflare rejects a service binding to a Worker that does not exist yet. Deploy the API first, then the web app.

## Solution

### 0. Record the baseline

- **Do:** Record the template commit you start from, and the tool versions:
  ```sh
  git ls-remote https://github.com/niway-dev/monorepo-template.git HEAD
  bun --version
  node --version
  ```
- **Check:** The template HEAD is `d2c28c7` or later. Write the commit and versions in the pull request description under "Before".

### 1. Create the project from the template

- **Do:**
  ```sh
  git clone https://github.com/niway-dev/monorepo-template.git <name>
  cd <name>
  bun run customize --pattern client-server-hono --name <name> --yes --skip-verify
  ```
  Then delete the clone's own git history: `rm -rf .git && git init`.
- **Check:** `ls apps` prints `server-hono` and `web-hono` only. The `customize` command exits 0.

### 2. Install and format

- **Do:**
  ```sh
  bun install
  bun run format
  ```
  Commit the formatting as its own commit, so the first real change is easy to review.
- **Check:** `bun run verify; echo $?` prints `0`. On one run on 2027-01-01 it took about 15 s.

### 3. Create the local env files

- **Do:** Create `apps/server-hono/.env` with a database URL and an auth secret:
  ```sh
  DATABASE_URL=postgres://<user>:<password>@<host>/<database>
  BETTER_AUTH_SECRET=<output of: openssl rand -base64 32>
  ```
  Create `apps/web-hono/.env` with `VITE_SERVER_URL=http://localhost:3000`, which the web app uses when it runs outside Cloudflare. Keep the values in the owner's secret manager, not in the repository.
- **Check:** `git check-ignore apps/server-hono/.env apps/web-hono/.env` prints both paths. `find apps -name ".dev.vars"` prints nothing.

### 4. Check the env schema and the tests

- **Do:**
  ```sh
  bun run env:check
  bun run check-types
  bun run lint
  bun run test:unit
  ```
- **Check:** Each command exits 0. `bun run lint` may print the two `no-empty-file` warnings (see Analysis).

### 5. Run the API

- **Do:** In one terminal, `bun run dev:server-hono`. It listens on port 3000.
- **Check:**
  ```sh
  curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/api/v1/health      # 200
  curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/api/v1/todos        # 401, no session
  ```

### 6. Run the web app through its proxy

- **Do:** In a second terminal, `bun run dev:web-hono`. It listens on port 3001.
- **Check:**
  ```sh
  curl -s -o /dev/null -w '%{http_code}\n' localhost:3001/                    # 200
  curl -s -o /dev/null -w '%{http_code}\n' localhost:3001/api/v1/health       # 200, forwarded to the API
  curl -s -o /dev/null -w '%{http_code}\n' localhost:3001/api/v1/todos        # 401, forwarded
  curl -s localhost:3001/api/auth/get-session                                 # null when signed out
  ```

### 7. Build the web app against the API

- **Do:**
  ```sh
  cd apps/web-hono && VITE_SERVER_URL=http://localhost:3000 bun run build
  ```
- **Check:** The command exits 0. On one run on 2027-01-01 it took about 2.5 s.

### 8. Add a feature through the layers (not run)

- **Do:** Put the business rule in `packages/application/src/<feature>/` as a use case. It takes a repository interface from `packages/domain`. The repository class lives in `packages/infra-db`. The API route in `apps/server-hono/src/modules/<feature>/` calls the use case and is wired through the oRPC contract. The dependency rule is: domain is imported by everything and imports nothing; application imports only domain; infra packages import domain and never application; only the apps wire them together.
- **Check:** `grep -rln "from \"@<name>/infra" packages/domain/src packages/application/src` prints nothing. This check was not run in the verification; run it after adding the feature.

### 9. Check that sign-in sets a cookie the web app can use (not run)

- **Do:** Sign up through the web app at `localhost:3001`, then read the session.
- **Check:** `curl -s localhost:3001/api/auth/get-session` returns a session object, not `null`. This requires a database with migrations applied, which was not run in the verification. Run `bun run db:generate` and `bun run db:migrate` first.

### 10. Deploy (not run)

- **Do:** Deploy the API first, then the web app:
  ```sh
  cd apps/server-hono && bun run deploy
  cd ../web-hono && bun run deploy
  ```
  `bun run deploy` runs through varlock, which reads the env schema and pushes the secrets. Do not use the `wrangler-action` secrets input, and do not add a `vars` block to `wrangler.jsonc`.
- **Check:** `curl -s -o /dev/null -w '%{http_code}\n' https://<api-host>/api/v1/health` prints `200`. The deploy itself was not run in the verification.

## New output

A project with a web app and an API, both with the same layers, the same env checks and the same proxy. Fill in the table in the pull request:

| Measure                      | Before | After (one run, 2027-01-01) |
| ---------------------------- | ------ | --------------------------- |
| `bun install` (local)        |        | not measured                |
| `bun run verify` (local)     |        | about 15 s, exit 0          |
| `bun run build` in web-hono  |        | about 2.5 s, exit 0         |
| API health through the proxy |        | 200                         |

Done when:

- Steps 4 to 7 pass.
- The proxy checks in step 6 return the codes listed.
- A planted type error fails `bun run check-types`. Revert it.

## Stays out

- **Database migrations and sign-in with a database:** they need a live Postgres. Steps 8 and 9 say so.
- **Mobile:** this recipe does not wire a mobile app.
- **Deploy:** the deploy steps are written but were not run.
- **CI rules:** the template's PR workflow runs only on demand (`workflow_dispatch`), because the repository has one owner and no branch protection. Pull requests in a product repository should run the fast checks (`verify`, types, unit tests) on each PR, and the full checks and the deploy only from a release. That is how [rakoi-monorepo](https://github.com/niway-dev/rakoi-monorepo/blob/main/docs/features/ci-and-releases.md) runs it.

## Applied in

| Repository        | Pull request                                                | Result                                                                                                 |
| ----------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| monorepo-template | [#2](https://github.com/niway-dev/monorepo-template/pull/2) | The pattern shipped as a template option (`client-server-hono`). Scaffold only; no product uses it yet |
| rakoi-monorepo    | [#59](https://github.com/niway-dev/rakoi-monorepo/pull/59)  | Server functions moved to the oRPC client, so one contract serves the web app and mobile               |

Status stays Draft: the steps have run once in the template's generated project, and the product migration in rakoi-monorepo follows the same API shape but not every step above.

## Changelog

- 2027-01-01: First version, from monorepo-template and rakoi-monorepo.
