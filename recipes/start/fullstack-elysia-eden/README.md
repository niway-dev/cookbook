# Start a full-stack app on Elysia and Eden Treaty

> Status: Draft | Last verified: 2027-01-01 | Versions: Bun 1.5.0 (local), Node 24.21.0, Vite 7.3.0, Wrangler 4.110.0, Elysia and Eden as pinned in the template

This recipe creates a web app in TanStack Start and an API in Elysia. The web app calls the API with Eden Treaty, a typed client that takes its types straight from the API's code. Both run on Bun locally. The layers, env handling and deploy rules are those of the [full-stack Hono recipe](../fullstack-hono-orpc/README.md); this page covers what differs.

## Problem

A team wants the web app and the API to share types without writing a contract file. Eden Treaty gives that: the client's types come from the server's route definitions. The cost is that the web app must import a type from the server's source, and that the two must stay in step.

Signals that a repository has it:

- The web app writes request and response types by hand for each API route: `grep -rn "interface .*Response" apps/web*/src` lists them.
- A server route changes and the web app still compiles: that is the gap Eden closes. Check with `grep -rn "treaty<" apps/web*/src`; no match means the client is not typed from the server.

## Applies when

- The product is TypeScript end to end, with the web app and the API in one repository.
- The team prefers route definitions in Elysia over a separate contract file.

## Does not apply when

- The API must be called by clients that are not TypeScript, or must publish an OpenAPI document from a contract. Use [fullstack-hono-orpc](../fullstack-hono-orpc/README.md), which publishes OpenAPI from its contract.
- The team wants one shared contract package that both sides import, rather than the server's types. Use the Hono recipe.

## Analysis

- **Rejected: a separate contract package for Eden.** Eden already derives the client types from the server's `App` type. A contract package would repeat that type.
- **Rejected: importing server code into the web app.** The web app imports only the type: `import type { App } from "../../../server-elysia/src/index"`. A value import would pull the server's runtime into the browser bundle. Keep `import type`.
- **Trap: a type import across workspaces breaks when the server moves.** The relative path is the only link. Changing the server's entry file breaks the web app's type check, which is the intended signal. Run `bun run check-types` after any server route change.
- **Trap: the API URL differs between local and deployed.** The template's `getApiUrl()` reads `API_URL`, then `VITE_SERVER_URL`, then `http://localhost:3002`. Set one of them in the env, or the client points at the wrong port.
- **Trap: the verified run used the template's own Elysia port.** The Elysia server listens on 3002 and the web app on 3003. The Hono recipe uses 3000 and 3001. Do not run both stacks on the same ports.

## Solution

Follow the steps in [fullstack-hono-orpc](../fullstack-hono-orpc/README.md) for the shared parts: the baseline, the env files, the `.env` ignore check and the deploy order. The steps below replace its steps 1, 2, 3, 5, 6 and 7.

### 0. Record the baseline

- **Do:** Record the template commit and the tool versions, as in the full-stack Hono recipe.
- **Check:** The commit and versions are in the pull request description under "Before".

### 1. Create the project from the template

- **Do:**
  ```sh
  git clone https://github.com/niway-dev/monorepo-template.git <name>
  cd <name>
  bun run customize --pattern client-server-elysia --name <name> --yes --skip-verify
  rm -rf .git && git init
  ```
- **Check:** `ls apps` prints `server-elysia` and `web-elysia`. The `customize` command exits 0.

### 2. Install, format and verify

- **Do:**
  ```sh
  bun install
  bun run format
  ```
  Commit the formatting as its own commit.
- **Check:** `bun run verify; echo $?` prints `0`. On one run on 2027-01-01 it took about 21 s. Without the format step, verify fails on the generated files.

### 3. Create the local env files

- **Do:** Create `apps/server-elysia/.env` with `DATABASE_URL` and `BETTER_AUTH_SECRET` (see the Hono recipe, step 3). Create `apps/web-elysia/.env` with `VITE_SERVER_URL=http://localhost:3002`.
- **Check:** `git check-ignore apps/server-elysia/.env apps/web-elysia/.env` prints both paths. `find apps -name ".dev.vars"` prints nothing.

### 4. Check types, lint, env and unit tests

- **Do:**
  ```sh
  bun run check-types
  bun run lint
  bun run env:check
  bun run test:unit
  ```
- **Check:** Each exits 0 in the verification run.

### 5. Run the API

- **Do:** `bun run dev:server-elysia`. It listens on port 3002.
- **Check:** `curl -s -o /dev/null -w '%{http_code}\n' localhost:3002/api/v1/health` prints `200`.

### 6. Run the web app through its proxy

- **Do:** `bun run dev:web-elysia`. It listens on port 3003, and `VITE_SERVER_URL` must point at port 3002.
- **Check:**
  ```sh
  curl -s -o /dev/null -w '%{http_code}\n' localhost:3003/                   # 200
  curl -s -o /dev/null -w '%{http_code}\n' localhost:3003/api/v1/health      # 200, forwarded
  curl -s -o /dev/null -w '%{http_code}\n' localhost:3003/api/auth/get-session   # 200, body null when signed out
  ```

### 7. Prove the client is typed from the server (not run)

- **Do:** In `apps/server-elysia`, add a field to the health route's response. In `apps/web-elysia`, read that field from the Eden client.
- **Check:** `bun run check-types` passes. Then rename the field in the web app only: `bun run check-types` must fail. Revert both. This type-negative test was not run in the verification.

### 8. Build and deploy (not run)

- **Do:** Build the web app with `VITE_SERVER_URL` set to the deployed API, then deploy the API, then the web app, with `bun run deploy` in each app, as in the full-stack Hono recipe.
- **Check:** `curl -s -o /dev/null -w '%{http_code}\n' https://<api-host>/api/v1/health` prints `200`. Not run.

## New output

| Measure                    | Before | After (one run, 2027-01-01) |
| -------------------------- | ------ | --------------------------- |
| `bun run verify` (local)   |        | about 21 s, exit 0          |
| API health on its own port |        | 200 (port 3002)             |
| Web app through its proxy  |        | 200, 200, 200 (port 3003)   |

Done when:

- Steps 4 to 6 pass.
- Step 7 fails on a planted rename, and passes after the revert.

## Stays out

- **Database migrations and a signed-in session:** not run.
- **Deploy:** not run.
- **Mobile clients:** not covered.

## Applied in

| Repository        | Pull request                                                | Result                                                                                                             |
| ----------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| monorepo-template | [#2](https://github.com/niway-dev/monorepo-template/pull/2) | The Elysia pair shipped as a template option (`client-server-elysia`). Scaffold only; not applied in a product yet |

Status stays Draft: the scaffold exists in the template, and no product repository has followed these steps yet.

## Changelog

- 2027-01-01: First version, from monorepo-template and rakoi-monorepo.
