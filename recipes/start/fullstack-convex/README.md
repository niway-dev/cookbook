# Start a full-stack app on TanStack Start and Convex

> Status: Draft | Last verified: 2027-01-01 | Versions: Bun 1.5.0 (local), Node 24.21.0, Convex 1.51.0, @convex-dev/better-auth 0.13.1 (not in the verified run), Better Auth 1.7.29, Vite 7.3.0

This recipe creates a TanStack Start web app whose product data lives in Convex, which pushes changes to the browser in realtime. Sign-in stays in Better Auth with Postgres, so the Postgres database from the [full-stack Hono recipe](../fullstack-hono-orpc/README.md) is still needed. The layers, env rules and check commands are those of that recipe.

## Problem

A product needs data that changes on its own: a list that updates when another user edits it, with no refresh. Writing that yourself means a websocket server, subscriptions and cache invalidation. Convex provides all three, and the web app reads the data through a query that re-runs when the data changes.

Signals that a repository has it:

- The app polls for changes on a timer: `grep -rn "setInterval\|refetchInterval" apps/*/src` lists polling code.
- The app refetches whole lists after every write: `grep -rn "invalidateQueries" apps/*/src` shows the refetch calls to replace.

## Applies when

- Users must see each other's changes without refreshing.
- The team accepts Convex as the store for product data.

## Does not apply when

- The data is a plain request and response with no live updates. Use [fullstack-hono-orpc](../fullstack-hono-orpc/README.md); the extra service is not worth it.
- The data must stay in Postgres for other services to read. Convex data is read through Convex's own API, not SQL.

## Analysis

- **Rejected: Convex as the only database, with sign-in in Convex.** This is the alternative the template also ships (`packages/convex-auth-api`, Better Auth inside Convex). It is a valid option, but it changes the auth layer and pins Better Auth to the version range `@convex-dev/better-auth` supports (npm lists `>=1.7.25 <1.8.0`). This recipe keeps Better Auth on Postgres, so sign-in matches the Hono stack.
- **Rejected: Convex for every request.** Sign-in and non-live reads stay on Postgres. Convex is used where realtime pays for itself.
- **Trap: Convex module file names.** Files under `convex/` must use camelCase names with no hyphens. The template's `convex-api` test `modulePaths` fails on a hyphen. Keep the test in step 2.
- **Trap: the JWT keys are secrets and must be generated once.** Better Auth signs the tokens that Convex checks. The keys come from `bun run generate:convex-jwt-keys`. Copy them into the env once and keep them out of git.
- **Trap: Convex reads the issuer and key set from env.** `packages/convex-api/convex/auth.config.ts` uses a custom JWT provider with `AUTH_ISSUER`, `JWKS_DATA_URI` and RS256. Both values must match the generated keys.

## Solution

Follow the full-stack Hono recipe for the baseline, the env and `.env` ignore checks, and the Postgres setup. The steps below replace its steps 1, 3, 5, 6 and 7.

### 0. Record the baseline

- **Do:** Record the template commit, the tool versions, and `bunx convex --version`.
- **Check:** `bunx convex --version` prints `1.51.0` or the version you pinned. Write it in the pull request under "Before".

### 1. Create the project from the template

- **Do:**
  ```sh
  git clone https://github.com/niway-dev/monorepo-template.git <name>
  cd <name>
  bun run customize --pattern fullstack-fn-and-convex --name <name> --yes --skip-verify
  rm -rf .git && git init
  ```
- **Check:** `ls apps` prints `fullstack-fn-and-convex`. The `customize` command exits 0.

### 2. Install, format and verify

- **Do:** `bun install`, `bun run format`, and commit the formatting on its own.
- **Check:** `bun run verify; echo $?` prints `0`. On one run on 2027-01-01 it took about 14 s, and the `convex-api` unit tests ran, including `modulePaths`.

### 3. Generate the JWT keys and write the env

- **Do:**
  1. `bun run generate:convex-jwt-keys`. It prints `JWT_PRIVATE_JWK`, `JWT_KID`, `AUTH_ISSUER` and `JWKS_DATA_URI`.
  2. Put those values, with `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:3001` and `VITE_CONVEX_URL`, into `apps/fullstack-fn-and-convex/.env`. Keep the private key out of git.
- **Check:** `bun run generate:convex-jwt-keys` exits 0 and prints the four names. `git check-ignore apps/fullstack-fn-and-convex/.env` prints the path.

### 4. Check types, lint, env and unit tests

- **Do:**
  ```sh
  bun run check-types
  bun run lint
  bun run env:check
  bun run test:unit
  ```
- **Check:** Each exits 0 in the verification run.

### 5. Start Convex and the app (not run)

- **Do:** `bun run dev:convex:setup` to link a Convex deployment, then `bun run dev:fullstack-convex`. The setup writes `VITE_CONVEX_URL`. Set the JWT values on the deployment with `bunx convex env set` (not run).
- **Check:** The Convex dashboard shows the deployment with the functions from `convex/`. `curl -s -o /dev/null -w '%{http_code}\n' localhost:<port>/` prints `200`. The port is the one Vite prints; it was not confirmed in the verification run.

### 6. Check realtime (not run)

- **Do:** Open the app in two browser windows. Write a row in one window.
- **Check:** The row appears in the other window without a refresh. Not run.

### 7. Deploy (not run)

- **Do:** Deploy the Convex functions and the web app with the template's deploy scripts. Set the JWT values on the production deployment first.
- **Check:** The production URL returns `200` on `/`. Not run.

## New output

| Measure                            | Before | After (one run, 2027-01-01) |
| ---------------------------------- | ------ | --------------------------- |
| `bun run verify` (local)           |        | about 14 s, exit 0          |
| `bun run generate:convex-jwt-keys` |        | exit 0, four values printed |
| `bunx convex --version`            |        | 1.51.0                      |

Done when:

- Step 2 and step 4 pass.
- Step 3 prints the four JWT values and they are in the env, not in git.
- Step 6 shows a change in a second window without a refresh. This has not been run yet.

## Stays out

- **Convex deployment, `convex env set`, the realtime check, and the production deploy:** not run.
- **Database migrations and sign-in against Postgres:** not run.
- **Sign-in in Convex:** the alternative (`packages/convex-auth-api`) is not set up here.

## Applied in

| Repository        | Pull request                                                  | Result                                                                               |
| ----------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| monorepo-template | [#1](https://github.com/niway-dev/monorepo-template/pull/1)   | The Convex realtime pattern (`fullstack-fn-and-convex`) shipped as a template option |
| monorepo-template | [#28](https://github.com/niway-dev/monorepo-template/pull/28) | A guard against non-camelCase module paths under `convex/`                           |

Status stays Draft: the scaffold and the guard exist in the template. No product repository has run these steps yet.

## Changelog

- 2027-01-01: First version, from monorepo-template and rakoi-monorepo.
