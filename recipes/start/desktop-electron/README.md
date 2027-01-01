# Start an Electron desktop app in a Bun monorepo

> Status: Draft | Last verified: 2027-01-01, partly (the template's manifest and the Electron pull requests were read; the scaffold was not run to completion in a scratch app, so no Electron check below was run here) | Versions: Electron 44 and electron-vite 5 (the public template's pins), Electron 45.8.3 and electron-vite 6.0.0 are the npm `latest` at the time of writing and are not tested, electron-builder 26.18.0, electron-updater 6.8.11, install-electron 1.0.0

Adds an Electron app at `apps/desktop-electron` next to the web and mobile apps. The app runs as a local-first client: it starts from a `main`, `preload` and `renderer` split, talks to the main process through a typed IPC contract, and pins its data folder so a rename does not move user data.

## Problem

An Electron app in a monorepo fails in a few predictable ways. Each one looks like a different bug:

- **`bun run dev` stops with "Electron uninstall".** The `electron` package downloads its binary in an install step. On a fresh clone that step did not run, so the binary is missing (monorepo-template [pull request 23](https://github.com/niway-dev/monorepo-template/pull/23) found this).
- **Native modules crash at start.** A module such as `better-sqlite3` is built for the system Node version. Electron has its own module version, so `require` fails with a mismatch error.
- **User data moves after a rename.** Electron derives the data folder from the product name. Renaming the app, or running a dev build under a different name, opens an empty data folder.
- **An IPC call fails only in the packaged app.** A channel name used in the renderer has no handler in the main process. Nothing fails at build time.
- **The dev build shows the Electron logo in the Dock.** The Dock icon comes from the packaged app bundle, so the dev process shows the default icon.

Signals that a repository has it:

- The app is missing: `ls apps/desktop-electron 2>&1 | head -1` prints "No such file or directory".
- No binary step in the scripts: `grep -n 'electron:install' apps/desktop-electron/package.json` prints nothing.
- No pinned data folder: `grep -rn "setPath('userData'" apps/desktop-electron/src` prints nothing.
- Untyped channels: `grep -rn "ipcRenderer.invoke" apps/desktop-electron/src` prints a string literal outside a shared contract file.

## Applies when

- The monorepo already has a web app, and the desktop app shares its domain, application and i18n packages.
- The app needs a tray or menu-bar icon, a global shortcut, or a Dock presence that a browser cannot provide.
- The data is local first, so the app keeps its own database file in the user data folder.

## Does not apply when

- The app only needs a browser window. A web app in a browser tab is enough.
- The team picked Tauri for a smaller binary. Follow [the Tauri recipe](../desktop-tauri/) instead. The monorepo can run both, as the public template does.
- The app will be distributed only to developers who run it from source. Skip the packaging steps (13 and 14) until a release is planned.

The shared monorepo foundations (workspaces, domain packages, the lint and type-check commands) are in [the Hono and oRPC fullstack recipe](../fullstack-hono-orpc/). This recipe does not repeat them.

## Analysis

- **Rejected: a `postinstall` hook to download the binary.** Bun does not run install scripts of dependencies unless they are trusted, so the download can be skipped without a visible error. A script in the app's `package.json` that runs before `dev` and `start` is deterministic, and the public template uses that (`electron:install`, called from `dev`, `start` and the package scripts).
- **Rejected: rebuilding native modules on every install.** A rebuild takes minutes. The template runs `rebuild:native` only when the Electron version or the module changes, and records a stamp file under `node_modules` to know when. Set `npmRebuild: false` in the builder config so electron-builder does not rebuild a second time during packaging.
- **Rejected: leaving the data folder to Electron's default.** Electron puts the data folder under the product name. Call `app.setPath('userData', ...)` before the `ready` event, with a fixed folder name, so a dev build and a release build read the same data on purpose, or deliberately separate it.
- **Rejected: calling `ipcRenderer` from the renderer.** Expose only named functions through the preload script. Define the channel names and payload types once in a shared file, and let both the preload and the main process import them. A wrong name then fails type checking instead of failing at runtime.
- **Trap: the dev Dock icon is the Electron logo.** Set it in code with `app.dock.setIcon(...)` inside a dev-only branch, and the packaged app keeps its own icon. A desktop recording app in the [public kaipu-record repository](https://github.com/niway-dev/kaipu-record/pull/366) fixed Dock behaviour in the same area.
- **Trap: auto-update on macOS needs a signed app.** The macOS updater refuses an unsigned build. An unsigned `dmg` still installs, so check the install first and treat updates as a separate, signed release.
- **Trap: the update feed URL is frozen into the binary.** `electron-builder` writes the publish URL at build time. Changing the URL needs a new build, not a config change.
- **Trap: a release uploads the feed file last.** The feed lists the files of the new version. If the feed goes up first, clients see a version whose files are not there yet. Upload the files, then the feed.
- **Trap: the tray icon looks wrong in dark mode on macOS.** Use a template image, a black shape with transparency. Electron then tints it for the menu bar.

## Solution

Run the steps in order. Work in one pull request.

### 0. Record the baseline

- **Do:** From the monorepo root, record the state of the checks the New output compares:
  ```sh
  bun -v
  ls apps/desktop-electron 2>&1 | head -1
  bun run check-types 2>&1 | tail -3
  ```
- **Check:** `ls apps/desktop-electron` fails with "No such file or directory" if the app does not exist yet. Write the output in the pull request description under "Before".

### 1. Create the app with the template's scripts

- **Do:** Create `apps/desktop-electron/package.json` with the scripts of the public template's package (monorepo-template, `apps/desktop-electron/package.json`, merged in [pull request 22](https://github.com/niway-dev/monorepo-template/pull/22)). Keep these scripts: `electron:install`, `dev`, `start`, `build`, `check-types`, `test`, and the three `package:*` scripts. Set `"name"` to your scope and `"private": true`. Add `electron`, `electron-vite`, `electron-builder`, `electron-updater` and `@electron-toolkit/*` at the versions in that file.
  Then add `src/main`, `src/preload` and `src/renderer` with an `electron.vite.config.ts` that builds all three. The `main` entry of the package is `./out/main/index.js`.
- **Check:** `bun install` at the root exits 0, and `cd apps/desktop-electron && bun run check-types` exits 0. The template has the same folders and the same three entries.

### 2. Install the Electron binary before `dev` and `start`

- **Do:** Keep `electron:install` as a normal script, and call it from `dev`, `start` and every `package:*` script, as the template does: `"dev": "bun run electron:install && electron-vite dev"`. Do not put it in a `postinstall` hook.
- **Check:** Delete the binary (`rm -rf node_modules/electron/dist`), then run `cd apps/desktop-electron && bun run dev`. The install step runs first, and the app window opens. Without the step, the run stops with "Electron uninstall" (the failure that [pull request 23](https://github.com/niway-dev/monorepo-template/pull/23) fixed).

### 3. Rebuild native modules once per change

- **Do:** If the app uses a native module, add a `rebuild:native` script that runs the module's Electron rebuild, and write a stamp file under `node_modules` after a successful run. Run it again only when the Electron version or the native module version changes. In `electron-builder.yml`, set `npmRebuild: false`.
- **Check:** Run `bun run rebuild:native` twice. The second run prints that the stamp matches and does no rebuild. Delete the stamp, and the rebuild runs again.
- **Skip this step** if the app has no native module. Then the check is that `grep -n npmRebuild apps/desktop-electron/electron-builder.yml` prints nothing, and no script mentions a rebuild.

### 4. Define the IPC contract once

- **Do:** Create `src/shared/ipc.ts` with one object listing each channel's name, input type and output type. Import it in the preload script (which exposes one named function per channel) and in the main process (which registers one handler per channel). Type the handler registry as a mapped type over every channel, so a channel without a handler fails `check-types`.
- **Check:** `bun run check-types` exits 0. Then rename one channel in the shared file only, and `check-types` fails in the preload or the main process. Revert the rename.

### 5. Pin the data folder

- **Do:** In the main process, call `app.setPath('userData', path.join(app.getPath('appData'), '<fixed-folder-name>'))` before the `ready` event. Use a name that does not depend on the product name, so a rename does not move data.
- **Check:** Start the app once, write one value through the app, close it. Change `productName` in `package.json`, and start again. The value is still there, because the folder name is fixed in code.

### 6. Add the tray icon and the dev Dock icon

- **Do:** Create the tray with a template image (`nativeImage` with a file name ending in `Template.png`, black on transparent). In the main process, inside a dev-only branch, call `app.dock.setIcon(...)` with the app's icon.
- **Check:** `bun run dev` shows the tray icon in the macOS menu bar, and it turns white when the menu bar is dark. The Dock shows your icon, not the Electron logo.

### 7. Set the window and security defaults

- **Do:** In every `BrowserWindow`, set `contextIsolation: true`, `sandbox: true` and `nodeIntegration: false`. Load only your own pages: a `will-navigate` handler blocks navigation to other origins, and `setWindowOpenHandler` opens external links in the system browser.
- **Check:** `grep -rn "nodeIntegration: true" apps/desktop-electron/src` prints nothing. In the running app, open DevTools and run `typeof require` in the console: the result is `undefined`.

### 8. Run the unit tests and the build

- **Do:** Run the tests and the production build. Tests cover the IPC contract (step 4) and the data folder rule (step 5).
- **Check:** `cd apps/desktop-electron && bun run test` exits 0, and `bun run build` exits 0 and writes `out/main/index.js`.

### 9. Build an unsigned app for a local check

- **Do:** Run the directory build, which makes the app bundle without a `dmg` or a signature:
  ```sh
  cd apps/desktop-electron && bun run package:dev
  ```
- **Check:** The command exits 0 and writes an app bundle under `dist/`. Open it, and the window and tray work as in step 6. Expect macOS to warn that the app is from an unidentified developer.

### 10. Sign and release (separate change)

Signing and publishing need an Apple developer account, a signing identity, and a feed host. They are a separate change, with the steps in its own recipe. Do not add them in this pull request.

## New output

A `apps/desktop-electron` folder that type-checks, tests and builds with the monorepo's commands, starts with `bun run dev` on a fresh clone, and opens a window with a tray icon and a pinned data folder.

| Measure                                       | Before  | After        |
| --------------------------------------------- | ------- | ------------ |
| `apps/desktop-electron` exists                | no      | yes          |
| `check-types` errors                          | not run | 0            |
| `bun run test` result                         | not run | exit 0       |
| `bun run dev` on a fresh clone                | not run | window opens |
| Data survives a `productName` change (step 5) | not run | yes          |
| Unsigned app bundle from `package:dev`        | no      | yes          |

Done when:

- Step 2 passes on a clone with no `node_modules/electron`.
- Renaming a channel in the shared contract fails `check-types` (step 4).
- The data check in step 5 passes after a rename.

## Stays out

- **Code signing, notarization and auto-update feeds.** They need accounts and keys that belong in a secrets store, not in this repository. They are a separate recipe (step 10).
- **The app's own features.** The recipe gives the shell. Screens and the features behind them come after.
- **Windows and Linux packaging.** The `package:win` and `package:linux` scripts exist in the template, but they were not run for this recipe.
- **Sign-in through the system browser.** Needed only when the app has accounts. It uses a deep link and a PKCE code exchange, and it belongs in its own change.

## Applied in

| Repository        | Pull request                                                                                                                              | Result                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| monorepo-template | [feat: add a local-first Electron desktop app](https://github.com/niway-dev/monorepo-template/pull/22)                                    | Adds the app with the scripts in step 1                                                           |
| monorepo-template | [docs: record the template readiness review and fix the Electron postinstall gap](https://github.com/niway-dev/monorepo-template/pull/23) | Moves the binary install out of `postinstall` (step 2). A fresh clone failed to start before this |
| kaipu-record      | [fix: keep the app in the Dock and Cmd+Tab after toggles](https://github.com/niway-dev/kaipu-record/pull/366)                             | Dock and focus behaviour for a desktop recording app (step 6)                                     |
| kaipu-record      | [feat: add an instant capture shortcut](https://github.com/niway-dev/kaipu-record/pull/570)                                               | Global shortcut handling in the main process                                                      |
| kaipu-record      | [feat: menu-bar icon change](https://github.com/niway-dev/kaipu-record/pull/626)                                                          | Menu-bar template icon (step 6)                                                                   |

Status stays Draft. The public pull requests are merged, but the steps above were not run end to end in this recipe, and the template's Electron scaffold was not rebuilt in a scratch app.

## Changelog

- 2027-01-01: First version, from monorepo-template and kaipu-record. The template's manifest and pull requests were read; the Electron checks were not run.
