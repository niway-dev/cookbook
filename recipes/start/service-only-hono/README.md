# Start a backend service on Hono and oRPC

> Status: Draft | Last verified: 2027-01-01 | Versions: Bun 1.5.0 (local), Node 24.21.0, Hono 4.12.3, oRPC 1.13.5, Better Auth 1.7.29, Wrangler 4.110.0

This recipe creates one API service on Cloudflare Workers, with no web app. Several products call it: their web apps, their mobile apps or other services. It has the same layers, env handling and checks as the [full-stack recipe](../fullstack-hono-orpc/README.md), which holds the shared foundations. This page adds only what differs.

## Problem

Several products need the same backend: sign-in, the same data and the same business rules. If each product gets its own copy, a fix in one copy is missing from the others, and the copies drift apart.

Signals that a repository has it:

- Two repositories define the same auth or data code: `grep -rln "betterAuth(" --include=*.ts . | grep -v node_modules` lists more than one file across repositories.
- A product's API routes contain business rules that another product also needs: `grep -rn "split\|balance" apps/*/src/modules` lists the same logic in two places.

## Applies when

- The backend serves more than one client: web, mobile, or another service.
- The clients are on other origins, and each needs a fixed list of allowed origins.

## Does not apply when

- Only one web app uses the API. Use [fullstack-hono-orpc](../fullstack-hono-orpc/README.md); the web app proxy keeps the browser on one origin, which this recipe does not do.
- The service has a web front end in the same repository. Use the full-stack recipe.

## Analysis

- **Rejected: a proxy in front of the service.** Each client would need a proxy to share a site with the cookie. Clients on other origins instead call the service directly, with an explicit CORS allowlist.
- **Rejected: one allowlist that accepts any `*.example.com` origin.** A wildcard lets any site on that domain send authenticated requests. The allowlist is a fixed list of full origins, read from the `CORS_ORIGIN` variable.
- **Trap: the template's mobile-only CORS.** The client-server-hono pattern sets CORS to `exp://` and `mobile://` in code, not from an env variable. The service-only pattern reads `CORS_ORIGIN`. Do not copy CORS code from the full-stack pattern.
- **Trap: cookies across origins.** Clients on other origins need `SameSite=None; Secure`. The template sets both in `packages/infra-auth/src/config/base-config.ts`. Checked in step 5.
- **Trap: two products in one database.** Tables from both products share a database, so each product's Drizzle tables need their own prefix. The prefix is set once in `packages/infra-db/src/config/index.ts` and used by `drizzle.config.ts`. Change it before the first migration.

## Solution

Follow the steps in [fullstack-hono-orpc](../fullstack-hono-orpc/README.md) for the shared parts. The steps below replace its steps 1, 2, 3, 6 and 7.

### 0. Record the baseline

- **Do:** Record the template commit and the tool versions, as in the full-stack recipe.
- **Check:** The commit and versions are in the pull request description under "Before".

### 1. Create the project from the template

- **Do:**
  ```sh
  git clone https://github.com/niway-dev/monorepo-template.git <name>
  cd <name>
  bun run customize --pattern server-only-hono --name <name> --yes --skip-verify
  rm -rf .git && git init
  ```
- **Check:** `ls apps` prints `server-hono` only. The `customize` command exits 0.

### 2. Install and verify

- **Do:** `bun install`, then `bun run verify`. No formatting step is needed for this pattern.
- **Check:** `bun run verify; echo $?` prints `0`. On one run on 2027-01-01 it took about 10 s. `bun install` took about 3.4 s and 253 packages.

### 3. Set the table prefix and the allowed origins

- **Do:**
  1. In `packages/infra-db/src/config/index.ts`, set the prefix constant to this product's short name, for example `<PREFIX>`.
  2. Create `apps/server-hono/.env` with the values below. `CORS_ORIGIN` is a comma-separated list of full origins:
     ```sh
     DATABASE_URL=postgres://<user>:<password>@<host>/<database>
     BETTER_AUTH_SECRET=<output of: openssl rand -base64 32>
     CORS_ORIGIN=https://app.example.com,https://admin.example.com
     ```
- **Check:** `grep -n "tablesFilter" packages/infra-db/drizzle.config.ts` shows the new prefix. `git check-ignore apps/server-hono/.env` prints the path.

### 4. Check types, lint, env and unit tests

- **Do:**
  ```sh
  bun run check-types
  bun run lint
  bun run env:check
  bun run test:unit
  ```
- **Check:** Each exits 0 in the verification run. `bun run lint` reports two `no-empty-file` warnings on empty `index.ts` files (see the full-stack recipe's Analysis).

### 5. Run the service and check the health route, auth and CORS

- **Do:** `bun run dev:server-hono`. It listens on port 3000.
- **Check:**
  ```sh
  # health is public
  curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/api/v1/health                 # 200
  # a protected route needs a session
  curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/api/v1/todos                  # 401
  # an allowed origin gets the CORS headers, with credentials
  curl -s -i -H "Origin: https://app.example.com" localhost:3000/api/v1/health | grep -i "access-control-allow"
  # a disallowed origin gets no CORS header
  curl -s -i -H "Origin: https://evil.example.net" localhost:3000/api/v1/health | grep -ci "access-control-allow-origin"   # 0
  # the cookie attributes are SameSite=None and Secure
  grep -n "sameSite" packages/infra-auth/src/config/base-config.ts                   # "none"
  ```
  The allowed-origin response includes `Access-Control-Allow-Origin` and `Access-Control-Allow-Credentials: true` on health, on the preflight `OPTIONS` for `/api/v1/todos`, and on `/api/auth/get-session`. Those were checked in the verification run.

### 6. Add a feature in the layers (not run)

- **Do:** Follow step 8 of the full-stack recipe: use case in `packages/application`, repository interface in `packages/domain`, implementation in `packages/infra-db`, route in `apps/server-hono/src/modules`.
- **Check:** `grep -rln "from \"@<name>/infra" packages/domain/src packages/application/src` prints nothing.

### 7. Deploy one Worker (not run)

- **Do:** `cd apps/server-hono && bun run deploy`. There is no web Worker to deploy first.
- **Check:** `curl -s -o /dev/null -w '%{http_code}\n' https://<service-host>/api/v1/health` prints `200`. The deploy was not run in the verification.

## New output

A backend service with one Worker, one allowlist of origins, one table prefix and the checks above.

| Measure               | Before | After (one run, 2027-01-01) |
| --------------------- | ------ | --------------------------- |
| `bun install`         |        | about 3.4 s, 253 packages   |
| `bun run check-types` |        | about 2.6 s, exit 0         |
| `bun run test:unit`   |        | about 2.0 s, exit 0         |
| `bun run verify`      |        | about 10 s, exit 0          |
| Health and auth codes |        | 200 and 401                 |

Done when:

- Step 4 and step 5 pass.
- An origin not in `CORS_ORIGIN` gets no CORS header.
- A planted type error fails `bun run check-types`. Revert it.

## Stays out

- **Database migrations and a signed-in session:** need a live Postgres. Not run.
- **Clients:** the web and mobile apps that call the service are in their own recipes or repositories.
- **Deploy:** written, not run.

## Applied in

| Repository        | Pull request                                                  | Result                                                                                                            |
| ----------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| monorepo-template | [#14](https://github.com/niway-dev/monorepo-template/pull/14) | The backend-only pattern shipped as a template option (`server-only-hono`). Scaffold only; no product runs it yet |

Status stays Draft: applied once, as the template's scaffold, and not yet in a product.

## Changelog

- 2027-01-01: First version, from monorepo-template and rakoi-monorepo.
