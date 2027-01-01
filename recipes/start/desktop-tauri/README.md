# Start a Tauri 2 desktop app in a Bun monorepo

> Status: Draft | Last verified: 2027-01-01, partly (scaffold, install, web build and `cargo check` ran in a scratch app; `tauri dev`, `cargo test`, `tauri build` and the updater did not run) | Versions: Tauri CLI 2.13.1 (`@tauri-apps/cli`), Bun 1.5.0, Node 24.21, Rust (cargo) 1.100.1, Vite and React from the `react-ts` template

Adds a Tauri 2 app at `apps/desktop-tauri`. The web layer is React in a system webview, and the native layer is Rust. The recipe sets the choices that are hard to change later: where data lives, how the two sides talk, and how the dev server and the updater are wired.

## Problem

A Tauri app in a monorepo fails in a few predictable ways:

- **Two copies of React.** The app and a shared UI package each resolve `react`, so hooks fail with "Invalid hook call".
- **The dev window opens blank.** The Rust side loads `http://localhost:1420`, but Vite picked another port because 1420 was busy.
- **Command types drift.** The Rust command and the TypeScript call disagree on a field name, and nothing fails until the call runs.
- **The database cannot run a transaction.** The official SQL plugin does not expose transactions, so a write that touches two tables can leave half the data behind.
- **Updates fail to verify.** The updater checks a signature, and the key pair is missing or the public key in the config does not match.

Signals that a repository has it:

- The app is missing: `ls apps/desktop-tauri 2>&1 | head -1` prints "No such file or directory".
- No dedupe: `grep -n dedupe apps/desktop-tauri/vite.config.ts` prints nothing when React is shared.
- No fixed port: `grep -n strictPort apps/desktop-tauri/vite.config.ts` prints nothing.

## Applies when

- The monorepo has a web app, and the desktop app reuses its domain and application packages.
- The app needs a small binary or a low memory footprint, and the team accepts Rust for the native part.
- The data is local first, and the app owns its database file.

## Does not apply when

- The team already ships an Electron app and wants one runtime. Follow [the Electron recipe](../desktop-electron/) instead.
- The app needs a native API that Tauri does not expose and that needs a lot of custom Rust. Check the plugin list before starting.

The shared monorepo foundations (workspaces, the domain package, the lint and type-check commands) are in [the Hono and oRPC fullstack recipe](../fullstack-hono-orpc/). This recipe does not repeat them.

## Analysis

- **Rejected: a JavaScript database plugin for the local data.** The SQL plugin does not expose transactions, so a multi-table write cannot be atomic from TypeScript. Keep the database in Rust, and expose typed commands that run each write in one transaction.
- **Rejected: hand-written command types.** Generate the TypeScript bindings from the Rust signatures with `tauri-specta`, and pin the version with an exact `=` in `Cargo.toml`. An exact pin keeps the generated file from changing when a dependency updates.
- **Rejected: putting business rules in Rust.** The rules are in TypeScript use cases that run in the webview, and Rust only stores and retrieves. This keeps one rule set shared with the web app.
- **Trap: two React copies.** Add `resolve.dedupe: ['react', 'react-dom']` in `vite.config.ts`, as the template does, so every package imports the same copy.
- **Trap: a port clash opens a blank window.** Set `server.strictPort: true` on port 1420, and set `build.devUrl` in `tauri.conf.json` to the same address. Then Vite fails loudly on a clash instead of moving to another port.
- **Trap: a signed update needs a key pair kept out of git.** Generate the key with `bun run tauri signer generate` and store the private key in the secrets store. Only the public key goes in `tauri.conf.json`. Losing the private key means no existing install can be updated.
- **Trap: `createUpdaterArtifacts` on a local build.** It makes the build look for the signing key. Turn it off for local builds and on for the release job only.
- **Trap: Linux needs WebKitGTK and its build tools.** Without `libwebkit2gtk` and the GTK headers, `cargo` fails in the system library step, not in Rust code. Install the packages from the Tauri prerequisites page for your distribution before step 2.

## Solution

Run the steps in order. Work in one pull request.

### 0. Record the baseline

- **Do:** From the monorepo root, record the tools and the checks the New output compares:
  ```sh
  bun -v
  cargo --version
  ls apps/desktop-tauri 2>&1 | head -1
  ```
- **Check:** `cargo --version` prints a version. `ls apps/desktop-tauri` fails with "No such file or directory" if the app does not exist yet. Write the output in the pull request description under "Before".

### 1. Scaffold the app with the React template

- **Do:** Create the app with `create-tauri-app`, using the React TypeScript template and Bun. Pick a neutral identifier, such as `dev.example.desktop`, and change it before the first release. Do not use a personal user name in it.
  ```sh
  bunx create-tauri-app@latest apps/desktop-tauri --template react-ts --manager bun --yes
  ```
  Then set the package name to your scope and `"private": true` in `apps/desktop-tauri/package.json`, and add the app to the root workspaces.
- **Check:** `cd apps/desktop-tauri && bun install` exits 0, and `bun run build` exits 0 (the scratch run took 415 ms for `tsc && vite build`). `bun run tauri --version` prints `2.13.1` or the version you pinned.

### 2. Check that the Rust side compiles

- **Do:** Run a compile check of the Rust crate, without building an app bundle:
  ```sh
  cd apps/desktop-tauri/src-tauri && cargo check
  ```
- **Check:** `cargo check` exits 0. In the scratch run it finished in about 34 s on an Apple Silicon Mac, and the first run downloads crates, so it is slow. If it fails on Linux, install the WebKitGTK packages named in the Analysis section.

### 3. Fix the Vite settings for one React and a fixed port

- **Do:** In `vite.config.ts`, add `resolve.dedupe: ['react', 'react-dom']`, set `server.port: 1420` and `server.strictPort: true`, and make `build.devUrl` in `src-tauri/tauri.conf.json` the same `http://localhost:1420`.
- **Check:** `grep -n "strictPort: true" apps/desktop-tauri/vite.config.ts` prints the line. Occupy the port (`python3 -m http.server 1420` in another terminal), run `bun run dev` in the app, and Vite exits with an error instead of picking another port. Stop the other server.

### 4. Generate typed commands

- **Do:** Add `tauri-specta` and its `specta` dependency to `src-tauri/Cargo.toml`, each with an exact version `=x.y.z`. Export the commands from Rust, and configure the generator to write the bindings file into `src/` (check the version's docs for the exact option). Import the generated functions in the web code, and do not write those calls by hand.
- **Check:** Run a debug build, which writes the bindings file. Then rename one argument in the Rust command only, run the build again, and the TypeScript type check fails at the call site. Revert the rename.

### 5. Keep the database in Rust

- **Do:** Open the SQLite file in Rust, in the app's data directory from the path API, and expose one typed command per operation. Each command that writes more than one table runs inside one transaction. Business rules stay in the TypeScript use cases, which call these commands.
- **Check:** Write a test in Rust (`cargo test`) that makes a two-table write and forces an error in the second statement. The first table is unchanged afterwards. This check was not run for this recipe; treat it as a required check in your pull request.

### 6. Prepare the updater key, without committing it

- **Do:** Generate a key pair with `bun run tauri signer generate`, and store the private key and its password in the secrets store. Put only the public key in `tauri.conf.json` under the updater plugin. Set `createUpdaterArtifacts` to `false` for local builds.
- **Check:** `grep -rn "PRIVATE KEY" apps/desktop-tauri` prints nothing. `grep -n createUpdaterArtifacts apps/desktop-tauri/src-tauri/tauri.conf.json` shows `false`.

### 7. Run the app and build once

- **Do:** Start the app in development mode, and build one bundle without the updater artifacts:
  ```sh
  cd apps/desktop-tauri && bun run tauri dev
  ```
- **Check:** `tauri dev` opens a native window that shows the React start screen. The scratch run did not reach this step, so the window is not verified here. A `bun run tauri build` that finishes and writes a bundle under `src-tauri/target/release/bundle` is the check for the release path, and it was not run either.

## New output

A `apps/desktop-tauri` folder that type-checks and builds on the monorepo commands, compiles its Rust side, uses one React copy, fails on a port clash, and generates its command types from Rust.

| Measure                       | Before  | After                    |
| ----------------------------- | ------- | ------------------------ |
| `apps/desktop-tauri` exists   | no      | yes                      |
| `bun run build` (web)         | not run | exit 0 (415 ms, scratch) |
| `cargo check`                 | not run | exit 0 (34 s, scratch)   |
| `cargo test` (step 5)         | not run | not run here             |
| `tauri dev` window opens      | not run | not run here             |
| `tauri build` writes a bundle | not run | not run here             |

Done when:

- Step 2 and step 3 checks pass.
- The generated bindings change when a Rust signature changes (step 4).
- A two-table write is atomic in the Rust test (step 5).

## Stays out

- **Code signing and notarization.** They need accounts and keys, and they are a separate change.
- **Update hosting.** Where the update feed lives is a release decision. Step 6 prepares only the key pair.
- **Mobile targets.** Tauri 2 can build for mobile, but this recipe covers desktop only.
- **The SQL plugin.** It is rejected for the reason in the Analysis section.

## Applied in

| Repository        | Pull request                                                                                                        | Result                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| monorepo-template | [feat(desktop): add a Tauri desktop app alongside Electron](https://github.com/niway-dev/monorepo-template/pull/25) | Adds the Tauri app next to the Electron app, with the same web layer |

Status stays Draft. The public template is the only public source, and the steps above were not run end to end here (see the New output table).

## Changelog

- 2027-01-01: First version, from monorepo-template. Scaffold, install, web build and `cargo check` were run in a scratch app. The window, tests and bundle steps were not run.
