# Start an Expo app in a Bun and Turborepo monorepo

> Status: Draft | Last verified: 2027-01-01, partly (scaffold, install, lint, type check, Expo config and export ran in a scratch app; Metro, device, emulator and backend steps did not run) | Versions: Expo SDK 57 (`expo` 57.0.34 from the template, 57.0.9 in the reference app), React Native 0.86.2, Bun 1.5.0, Xcode 27.3, Node 24.21

Adds an Expo (React Native) app at `apps/mobile`. It imports only the shared domain package, talks to the API over HTTPS, runs as a development build with its own identity, and signs in through Better Auth.

## Problem

An Expo app in a monorepo fails in a few predictable ways. Each one shows up as a symptom that looks like a different problem:

- **Features silently do nothing in Expo Go.** Expo Go ships its own native manifest. A map with your Google key stays blank, and a custom scheme is ignored.
- **Metro cannot see workspace packages.** Imports of `@scope/domain` fail to resolve, or resolve to a stale copy.
- **Sign-in fails with "Invalid origin".** Better Auth rejects the `exp://` origin that Expo Go sends, unless the backend trusts it.
- **On Android 15 and later, the keyboard turns the screen grey.** `KeyboardAvoidingView` with `behavior="height"` collapses the layout.
- **Installing one variant replaces another.** Development, preview and production builds share an application id, so the last install wins.

Signals that a repository has it:

- The app is missing or not on SDK 57: `grep '"expo"' apps/mobile/package.json` prints nothing, or a version other than `~57.`.
- No workspace Metro setup: `grep -n watchFolders apps/mobile/metro.config.js` prints nothing.
- Android keyboard risk: `grep -rn 'behavior=' apps/mobile | grep -v 'Platform.OS === "ios"'` prints any line.
- An import outside the domain package: `grep -rnE "from ['\"]@scope/(infra|application)" apps/mobile` prints any line.

## Applies when

- The monorepo uses Bun workspaces and Turborepo, with a pure domain package (constants, types, schemas) that the API and web app already share.
- The app consumes an HTTP API, and its sign-in uses Better Auth or another session cookie.
- The team needs to run on a real device or emulator, not only Expo Go.

## Does not apply when

- The backend is Convex, which hosts the data and the auth. The client wiring differs, so follow that backend's recipe instead.
- The app is web-only, or it needs no native module and no device testing. Expo Go alone is enough then, and the steps for a development build can be skipped.

The shared monorepo foundations (workspaces, the domain package, the API client) are in [the Hono and oRPC fullstack recipe](../fullstack-hono-orpc/). This recipe does not repeat them.

## Analysis

- **Rejected: Expo Go for everything.** Expo Go cannot carry your native config (its own scheme, the Google Maps key) and cannot load a native module it does not bundle. Use it only while the app has no native needs. Once it does, build a development build, which is your own Expo Go compiled with your modules and config.
- **Rejected: a development build on every JS change.** The native shell (the compiled binary) and the JS bundle (served by Metro) are separate layers. Rebuild the shell only when native code or native config changes (a native dependency, `app.config`, the maps key, the SDK). For JS changes, reload Metro.
- **Rejected: `expo start --host localhost` for a development build.** It binds Metro to `127.0.0.1`, so the emulator's `10.0.2.2` connection is refused. Expo Go is the opposite case: it needs `--host localhost` plus `adb reverse tcp:8081 tcp:8081`.
- **Rejected: importing `@scope/application` or `@scope/infra-*` from the app.** Anything in the app bundle can be read. Only the domain package is safe. Step 2 makes ESLint fail on those imports.
- **Rejected: one app config for every variant.** Variants need their own name, scheme and application id, or they overwrite each other (step 5).
- **Trap: `expo lint` without a config installs ESLint and writes a default config.** It then reports errors from that default. Commit your own `eslint.config.js` first (step 2). In a fresh SDK 57 template, the default config reported one `react-hooks/set-state-in-effect` error in `src/hooks/use-color-scheme.web.ts` (checked in a scratch app). Step 4 handles it.
- **Trap: a fresh SDK 57 template fails `tsc --noEmit`.** It reports two "Cannot find module" errors for the web CSS imports, because the type reference file `expo-env.d.ts` is missing (checked in a scratch app). Step 4 adds it.
- **Trap: `bunx expo config` output has ANSI colour codes.** `grep` on it finds nothing unless you strip them. `NO_COLOR=1` does not strip them. The steps use `sed 's/\x1b\[[0-9;]*m//g'`.
- **Trap: Expo inlines only literal `process.env.NAME` reads.** Reading `process.env` as an object gives `undefined` in the bundle. Name every variable in full ([rakoi Android app pull request](https://github.com/niway-dev/rakoi-monorepo/pull/83)).
- **Trap: an SDK upgrade from 54 to 57 leaves stale keys in `app.json`.** `newArchEnabled` and `android.edgeToEdgeEnabled` are defaults now, and `expo-doctor` flags them. Remove them. Import navigation types from `expo-router/react-navigation`, not from `@react-navigation/*` ([rakoi SDK upgrade pull request](https://github.com/niway-dev/rakoi-monorepo/pull/66) and [rakoi Android app pull request](https://github.com/niway-dev/rakoi-monorepo/pull/83)).
- **Trap: Better Auth on Cloudflare Workers rejects a rewritten `origin` header.** Incoming request headers are immutable there, and cloning does not make them mutable. Send an explicit `origin` header from the client, as the reference app does ([rakoi Android app pull request](https://github.com/niway-dev/rakoi-monorepo/pull/83)). If the server must rewrite it, build a new `Headers` and a new `Request` instead.
- **Trap: `exp://` must be trusted, and the backend must redeploy.** Expo Go sends `exp://<host>:<port>` as the origin. `@better-auth/expo` trusts it automatically only when `NODE_ENV=development`, which a deployed backend is not. A change to `trustedOrigins` takes effect only after the backend redeploys.
- **Trap: an unused Better Auth endpoint left enabled.** The Expo authorization proxy was enabled but unused, and a known vulnerability affected it. Disable it with `disabledPaths` ([rakoi auth proxy pull request](https://github.com/niway-dev/rakoi-monorepo/pull/85)).
- **Trap: an incremental prebuild keeps the old application id.** After switching variants, the app silently reinstalls the previous one. Detect the mismatch and run `expo prebuild --clean` (step 8).
- **Trap: `behavior="height"` on Android 15 and later.** The IME no longer resizes the window under edge-to-edge, so `KeyboardAvoidingView` with `behavior="height"` measures a stale viewport and collapses its child to zero. The light grey default background of `react-native-screens` then shows through. On Android, `behavior` must be `undefined` ([React Native issue 49759](https://github.com/facebook/react-native/issues/49759)). Step 10 checks for it.
- **Trap: the Google Maps key is baked in at prebuild.** A plain JS reload does not apply it. Changing the key needs a clean prebuild and a rebuild.
- **Trap: a release build runs out of Gradle heap.** `mergeDexRelease` can fail with `OutOfMemoryError` once there are enough native dependencies. Fix it in a config plugin, not in `android/gradle.properties`, because `prebuild` regenerates that directory (step 13).

## Solution

Run the steps in order. Work in one pull request.

### 0. Record the baseline

- **Do:** From the monorepo root, record the tool versions and the current state of the checks the New output compares:
  ```sh
  bun -v
  node -v
  ls apps/mobile 2>&1 | head -1
  bun run check-types 2>&1 | tail -3
  ```
- **Check:** `bun -v` prints `1.5.0` or newer. `ls apps/mobile` fails with "No such file" if the app does not exist yet. Write the output in the pull request description under "Before".

### 1. Scaffold the app from Expo's SDK 57 template

- **Do:** Create the app in `apps/mobile` with the template tagged for SDK 57, without installing. Delete the nested lockfile and `node_modules`, because the root `bun.lock` owns every version. Set the package name to your scope.
  ```sh
  bunx --bun create-expo-app@latest apps/mobile --template default@sdk-57 --no-install
  rm -rf apps/mobile/bun.lock apps/mobile/node_modules
  ```
  Then set `"name": "@scope/mobile"` and `"private": true` in `apps/mobile/package.json`.
- **Check:** `grep '"expo":' apps/mobile/package.json` prints a `~57.` version. Run `bun install` at the root and it exits 0. In the scratch run this template installed 576 packages in 5.3 s on Bun 1.5.0.

### 2. Make it a workspace member and import only the domain

- **Do:**
  1. Add `"@scope/domain": "workspace:*"` to the app's `dependencies`. Add `"workspaces": ["apps/*", "packages/*"]` to the root `package.json` if it is missing.
  2. Replace `apps/mobile/eslint.config.js` with this file. It makes ESLint reject any import of the server packages:
     ```js
     // apps/mobile/eslint.config.js
     const { defineConfig } = require("eslint/config");
     const expoConfig = require("eslint-config-expo/flat");

     module.exports = defineConfig([
       expoConfig,
       { ignores: ["dist/*"] },
       {
         rules: {
           "no-restricted-imports": [
             "error",
             {
               patterns: [
                 {
                   group: [
                     "@scope/infra-*",
                     "@scope/infra-*/*",
                     "@scope/application",
                     "@scope/application/*",
                   ],
                   message:
                     "The mobile app imports only @scope/domain. Call the API for anything else.",
                 },
               ],
             },
           ],
         },
       },
     ]);
     ```
  3. Add `"lint": "expo lint"` and `"check-types": "tsc --noEmit"` to the app's scripts, and the same task names to `turbo.json`. Do not cache `start`.
- **Check:** `bun install --frozen-lockfile` at the root exits 0. `cd apps/mobile && bun run lint` exits 0. Then add a file with `import { x } from "@scope/infra-db";`, run `bun run lint`, and it exits 1 with `'@scope/infra-db' import is restricted`. Delete the file.

### 3. Point Metro at the workspace

- **Do:** Write `apps/mobile/metro.config.js`. It watches the monorepo root and resolves packages from the hoisted `node_modules`:
  ```js
  // apps/mobile/metro.config.js
  const { getDefaultConfig } = require("expo/metro-config");
  const path = require("path");

  const projectRoot = __dirname;
  const workspaceRoot = path.resolve(projectRoot, "../..");
  const config = getDefaultConfig(projectRoot);

  config.watchFolders = [workspaceRoot];
  config.resolver.nodeModulesPaths = [
    path.resolve(projectRoot, "node_modules"),
    path.resolve(workspaceRoot, "node_modules"),
  ];
  config.resolver.unstable_enablePackageExports = true;

  module.exports = config;
  ```
- **Check:** `cd apps/mobile && bunx expo export --platform android --output-dir /tmp/mobile-export-check` exits 0 and lists one `.hbc` bundle under `_expo/static/js/android/`. In the scratch app, the unmodified SDK 57 template exported in 24.8 s to a 3.7 MB bundle. Delete the output folder afterwards. (The scratch run used the template's default Metro config. The workspace config above was not run. Confirm that a `@scope/domain` import ends up in the bundle once the app imports it.)

### 4. Make the fresh template's checks pass

- **Do:**
  1. Add `apps/mobile/expo-env.d.ts` with this content. Expo generates it on `expo start`, and `tsc` needs it before then:
     ```ts
     /// <reference types="expo/types" />
     ```
  2. In `src/hooks/use-color-scheme.web.ts`, add a comment and a suppression above the `setHasHydrated(true);` line in the `useEffect`:
     ```ts
     // Web-only hydration flag: the first client render must match the server render.
     // eslint-disable-next-line react-hooks/set-state-in-effect
     setHasHydrated(true);
     ```
     The hook sets state in an effect on purpose, so the server and the first client render both return the same value.
- **Check:** `cd apps/mobile && bunx tsc --noEmit` exits 0, and `bun run lint` exits 0. Before this step, the scratch template gave two `tsc` errors and one lint error. `bunx expo-doctor` reported "21/21 checks passed" in the scratch app.

### 5. Give each variant its own name, scheme and id

- **Do:**
  1. Remove `name`, `scheme` and `version` from `app.json`. `app.config.ts` owns them from now on.
  2. Create `apps/mobile/app.config.ts`. Replace `dev.example.mobile` with your reverse-DNS id, and choose a scheme for each variant:
     ```ts
     // apps/mobile/app.config.ts
     import type { ConfigContext, ExpoConfig } from "expo/config";

     const BASE_ID = "dev.example.mobile";

     const VARIANTS = {
       development: {
         idSuffix: ".dev",
         name: "mobile-dev",
         scheme: "mobile-dev",
       },
       preview: {
         idSuffix: ".preview",
         name: "mobile-preview",
         scheme: "mobile-preview",
       },
       production: { idSuffix: "", name: "Mobile", scheme: "mobile" },
     } as const;

     type Variant = keyof typeof VARIANTS;

     const requested =
       process.env.APP_VARIANT ??
       process.env.EAS_BUILD_PROFILE ??
       "development";
     const variant: Variant =
       requested in VARIANTS ? (requested as Variant) : "development";
     const { idSuffix, name, scheme } = VARIANTS[variant];

     export default ({ config }: ConfigContext): ExpoConfig => ({
       ...(config as ExpoConfig),
       name,
       scheme,
       version: "1.0.0",
       ios: { ...config.ios, bundleIdentifier: `${BASE_ID}${idSuffix}` },
       android: { ...config.android, package: `${BASE_ID}${idSuffix}` },
     });
     ```
     The production id is the bare base id. Choose it once: a store id cannot change after the first release.
- **Check:** Run this for each variant and strip the colour codes:
  ```sh
  APP_VARIANT=preview bunx expo config --type public 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -E "^  (name|scheme)|bundleIdentifier"
  ```
  It prints `name: 'mobile-preview'`, `scheme: 'mobile-preview'` and `bundleIdentifier: 'dev.example.mobile.preview'`. With `APP_VARIANT=bogus` the output falls back to the development values (both checked in the scratch app).

### 6. Declare the profiles and their backend in `eas.json`

- **Do:** Create `apps/mobile/eas.json`. Each profile declares its own `APP_VARIANT` and its backend. The development profile declares no backend URL, so it reads your local `.env`. Put no secrets here; use EAS environment variables for those.
  ```json
  {
    "cli": { "appVersionSource": "remote" },
    "build": {
      "development": {
        "developmentClient": true,
        "distribution": "internal",
        "env": { "APP_VARIANT": "development" }
      },
      "preview": {
        "distribution": "internal",
        "android": { "buildType": "apk" },
        "env": {
          "APP_VARIANT": "preview",
          "EXPO_PUBLIC_API_URL": "https://<preview-api-host>"
        }
      },
      "production": {
        "autoIncrement": true,
        "android": { "buildType": "app-bundle" },
        "env": {
          "APP_VARIANT": "production",
          "EXPO_PUBLIC_API_URL": "https://<production-api-host>"
        }
      }
    }
  }
  ```
- **Check:** `node -e "const b=require('./apps/mobile/eas.json').build; for (const [p,c] of Object.entries(b)) console.log(p, c.env?.APP_VARIANT ?? 'MISSING')"` prints `development development`, `preview preview` and `production production`. A profile that prints `MISSING` has no variant and must be fixed.

### 7. Set the environment, and read it the one way that works

- **Do:**
  1. Create `apps/mobile/.env.example` with the variable names, no values, and add `.env` to `.gitignore`. Do not create `.dev.vars`: once it exists, Wrangler ignores every `.env` file.
  2. Read each variable with its literal name, for example `process.env.EXPO_PUBLIC_API_URL`. Expo replaces only those literal reads.
- **Check:** `grep -rn 'process.env' apps/mobile/src apps/mobile/app --include=*.ts --include=*.tsx | grep -v 'process.env.EXPO_'` prints only `process.env.EXPO_OS` reads from the template, or nothing. `git check-ignore -v apps/mobile/.env` prints a match.

### 8. Build the development build and check the layers

A development build is your own Expo Go: the native shell, with your modules and config, that loads JavaScript from Metro. Build it once, then change only JavaScript.

- **Do:**
  1. Add the build-and-install wrapper from step 13 and the script entries to `package.json`. Use the wrapper for every Android install, so the profile's id and backend are always right. Before the first install, remove Expo Go from the emulator: `adb uninstall host.exp.exponent`. Two apps that answer the same deep links confuse the install.
  2. Start Metro for the dev build with plain `expo start`, not `--host localhost`. Read the Metro host from the emulator: the app connects to `10.0.2.2:8081`, the emulator's alias for the host loopback.
  3. If you use Expo Go on a device or an emulator instead, run `expo start --host localhost` and `adb reverse tcp:8081 tcp:8081`.
- **Check:** `adb shell pm list packages | grep "dev.example.mobile.dev"` prints one line (the id from step 5). Metro prints `Waiting on http://localhost:8081`. The app opens on the emulator and shows its first screen. Change a string in a component, reload, and the change shows without a rebuild.

Rebuild the shell (run the wrapper again) when any of these change: a native dependency, `app.config.ts`, a native permission, the maps key, or the SDK. Change only JavaScript and reload Metro.

### 9. Connect Better Auth for each variant's origin

- **Do:**
  1. In the app, send an explicit `origin` header with every auth request. Its value is the variant's scheme followed by `://`, for example `mobile-dev://`. The reference app does this because, on Cloudflare Workers, the plugin cannot write to the request headers ([rakoi Android app pull request](https://github.com/niway-dev/rakoi-monorepo/pull/83)). Add the scheme to the backend's trusted origins.
  2. On the backend, set `trustedOrigins` to include `exp://`, and each variant's `<scheme>://`. Add the Expo authorization proxy to `disabledPaths` if your auth config does not use it ([rakoi auth proxy pull request](https://github.com/niway-dev/rakoi-monorepo/pull/85)).
  3. Deploy the backend before you install the new app. An app whose scheme the backend does not trust cannot sign in at all.
- **Check:** Against the deployed backend, this request is refused for a bad password, and not for the origin:
  ```sh
  curl -s -o /dev/null -w "%{http_code}\n" -X POST "https://<api-host>/api/auth/sign-in/email" \
    -H "origin: exp://192.168.0.2:8081" -H "content-type: application/json" \
    -d '{"email":"nobody@example.invalid","password":"not-a-password"}'
  ```
  The result is `401`, not `403`. A `403` with "Invalid origin" means `exp://` is not trusted, or the backend has not redeployed. The reference app saw `401` from production with this header ([rakoi Android app pull request](https://github.com/niway-dev/rakoi-monorepo/pull/83)).

### 10. Fix the Android keyboard and screen background

- **Do:**
  1. Set `behavior` so that Android gets `undefined`:
     ```tsx
     <KeyboardAvoidingView
       // Android must stay undefined: since API 35 the IME does not resize the window.
       behavior={Platform.OS === "ios" ? "padding" : undefined}
       style={{ flex: 1 }}
     >
     ```
  2. Give every stack screen a theme background, so a broken layout shows as a broken layout and not as grey:
     ```tsx
     <Stack screenOptions={{ contentStyle: { backgroundColor: theme.colors.background } }}>
     ```
  3. In `app.json`, leave `android.softwareKeyboardLayoutMode` at `"resize"` (the default). `"pan"` is worse under edge-to-edge.
- **Check:** `grep -rn 'behavior=' apps/mobile/app apps/mobile/components | grep -v 'Platform.OS === "ios"'` prints nothing. On an Android 15 or 16 device (an emulator on API 34 or lower does not show the bug), tap a text field: the keyboard opens and the field stays visible. This check is manual.

### 11. Add Google Maps, only if the app uses a map

Skip this step when the app has no map. On Android, `react-native-maps` always uses Google Maps, so it needs a key. iOS uses Apple Maps unless you set a provider, so it needs no key.

- **Do:**
  1. Put the key in `apps/mobile/.env` as `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`, and inject it in `app.config.ts`:
     ```ts
     android: {
       ...config.android,
       package: `${BASE_ID}${idSuffix}`,
       config: { ...config.android?.config, googleMaps: { apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY } },
     },
     ```
  2. In the Google Cloud project that owns the key, enable "Maps SDK for Android" (its API name is `maps-android-backend.googleapis.com`), turn on billing, and set the key's application restriction to None, or to "Android apps" with this app's package and the SHA-1 of the signing key. Read that SHA-1 from the keystore that the build uses, not from `~/.android`:
     ```sh
     keytool -list -v -keystore apps/mobile/android/app/debug.keystore -alias androiddebugkey -storepass android -keypass android | grep SHA1
     ```
  3. Run `bunx expo prebuild --clean --platform android` and rebuild. A JS reload does not apply the key.
- **Check:** On the emulator, `adb logcat -d | grep -iE "Google Maps Android API|Authorization failure|API key not found"` prints no line, and the map shows tiles. A grey map with only the "Google" logo means the key arrived and Google rejected it. Read the logged "Android Application (SHA;package)" line and compare it with the key's restriction. Restriction changes take 2 to 5 minutes to apply on Google's side.

### 12. Build a local release APK

- **Do:** Add this script. It prebuilds the native project cleanly, then builds a release APK for one architecture:
  ```json
  "build:apk": "expo prebuild --platform android --clean --no-install && cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a"
  ```
  The APK is signed with the default debug key. Do not upload it to a store.
- **Check:** `cd apps/mobile && bun run build:apk` ends with `BUILD SUCCESSFUL`, and `android/app/build/outputs/apk/release/app-release.apk` exists. The reference app measured `BUILD SUCCESSFUL in 1m 29s` and a 43 MB APK on an Apple Silicon Mac ([rakoi Android app pull request](https://github.com/niway-dev/rakoi-monorepo/pull/83)). Your time will differ.

### 13. Add the wrapper scripts, and a config plugin for the release heap

- **Do:**
  1. Create `apps/mobile/scripts/run-android.sh`. It installs one profile on the device, with that profile's id and backend. Make it executable with `chmod +x` and commit the bit:
     ```sh
     #!/bin/sh
     # usage: scripts/run-android.sh <profile> <debug|release>
     set -eu

     profile="$1"
     gradle_variant="$2"
     APP_VARIANT="$profile"
     export APP_VARIANT

     # Read the profile's env from eas.json, so a local install and a cloud build use the same backend.
     eval "$(node -e "
       const env = (require('./eas.json').build['$profile'] || {}).env || {};
       for (const [key, value] of Object.entries(env)) console.log(\`export \${key}='\${value}'\`);
     ")"

     expected_id="$(bunx expo config --type public 2>/dev/null | sed 's/\x1b\[[0-9;]*m//g' | sed -n "s/.*package: '\([^']*\)'.*/\1/p" | head -1)"
     current_id="$(sed -n "s/.*applicationId ['\"]\([^'\"]*\)['\"].*/\1/p" android/app/build.gradle 2>/dev/null | head -1)"

     # An incremental prebuild keeps the old application id. Clean when the profile changed.
     if [ -n "$current_id" ] && [ -n "$expected_id" ] && [ "$current_id" != "$expected_id" ]; then
       echo "android/ holds $current_id, but $profile needs $expected_id: clean prebuild"
       bunx expo prebuild --clean --platform android
     fi

     exec bunx expo run:android --variant "$gradle_variant"
     ```
  2. Add the package scripts:
     ```json
     "rebuild:android": "./scripts/run-android.sh development debug",
     "rebuild:android:preview": "./scripts/run-android.sh preview release",
     "build:local:android:preview": "APP_VARIANT=preview bunx eas-cli build --platform android --profile preview --local",
     "prebuild:clean": "expo prebuild --clean"
     ```
     Name the scripts by what they do: `rebuild:*` installs on a device, `build:*` produces an artifact. Delete any bare `"android": "expo run:android"`, because it skips the profile checks.
  3. Only if a release build fails with `OutOfMemoryError` in `mergeDexRelease`, add `apps/mobile/plugins/with-gradle-memory.js`. It sets the Gradle heap in the generated project, which a prebuild regenerates. Then register it in `app.config.ts`:
     ```js
     const { withGradleProperties } = require("expo/config-plugins");
     module.exports = (config) =>
       withGradleProperties(config, (c) => {
         const value =
           process.env.GRADLE_JVM_ARGS ||
           "-Xmx4096m -XX:MaxMetaspaceSize=1024m";
         const entry = { type: "property", key: "org.gradle.jvmargs", value };
         const i = c.modResults.findIndex(
           (p) => p.key === "org.gradle.jvmargs",
         );
         i === -1 ? c.modResults.push(entry) : (c.modResults[i] = entry);
         return c;
       });
     ```
- **Check:** `sh -n apps/mobile/scripts/run-android.sh` exits 0. The `expected_id` pipeline prints the profile's id: in the scratch run it printed `dev.example.mobile.dev` for the default development variant. `bun run rebuild:android` installs the development variant, and `adb shell pm list packages | grep dev.example.mobile.dev` lists it. Installing the preview variant after that does not replace it. (`sh -n` and the `expected_id` pipeline ran in the scratch app. The install did not run.)

### 14. Ignore build output, then run the checks

- **Do:** Add `*.apk`, `*.aab` and the generated `android/` and `ios/` folders to `.gitignore`. Then run the checks the New output compares.
- **Check:** These all exit 0 in `apps/mobile`: `bun run check-types`, `bun run lint`, `bunx expo-doctor` (reports "No issues detected"), and `bun run test` if the app has tests. `git status --short` shows no `.apk` or `.aab` file.

## New output

A `apps/mobile` folder that builds, lints and type-checks on the same commands as the rest of the monorepo, with one development build per variant on the device, and Better Auth working on the deployed backend.

| Measure                                                | Before  | After                                      |
| ------------------------------------------------------ | ------- | ------------------------------------------ |
| `apps/mobile` exists and is on SDK 57                  | no      | yes                                        |
| `expo-doctor` result                                   | not run | "No issues detected"                       |
| `tsc --noEmit` errors                                  | not run | 0                                          |
| `bun run lint` errors                                  | not run | 0                                          |
| Release APK build (`build:apk`)                        | not run | `BUILD SUCCESSFUL`, time and size recorded |
| Development build installed (`dev.example.mobile.dev`) | no      | yes                                        |
| Sign-in request from `exp://` origin                   | not run | `401`, not `403`                           |

Done when:

- Each check in steps 2, 4, 5, 9 and 14 gives the result in its Check line.
- Planting `@scope/infra-db` in the app fails lint (step 2), and removing it passes.
- Installing a preview build does not replace the development build on the device.
- The app opens on the emulator and shows its first screen, with a Metro reload working.

## Stays out

- **Screens, navigation and design.** This recipe builds the plumbing. The template's sample tabs and default icons stay until the app has its own design.
- **Store submission, EAS production signing, and over-the-air updates.** These need an account, a store listing and a signing plan. They are a separate change.
- **iOS builds and TestFlight.** The steps cover Android checks. The iOS checks are `expo run:ios` on a simulator whose runtime your Xcode ships, and they were not run here.
- **Backends other than Better Auth on a Hono server.** Convex and other hosts change steps 9 and 3. Follow that backend's recipe.
- **SDK upgrades.** Moving an app from one SDK to the next is its own change. Step 1 pins SDK 57 because the reference app runs on it. Newer SDK versions existed when this was written (SDK 58 was `latest` on npm).

## Applied in

| Repository        | Pull request                                                  | Result                                                                                                                                                                                                         |
| ----------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| rakoi-monorepo    | [#66](https://github.com/niway-dev/rakoi-monorepo/pull/66)    | SDK 54 to 57 upgrade. `expo-doctor` 19 of 20 checks at merge (one Bun dedupe warning, not a build blocker), 811 tests passed, 11 of 11 build and check-types tasks passed                                      |
| rakoi-monorepo    | [#83](https://github.com/niway-dev/rakoi-monorepo/pull/83)    | Android app builds and runs. Release APK `BUILD SUCCESSFUL in 1m 29s`, 43 MB, `arm64-v8a`. Sign-in shows the expected error on an Android 16 emulator. Explicit `origin` header fixes the immutable-header 500 |
| rakoi-monorepo    | [#85](https://github.com/niway-dev/rakoi-monorepo/pull/85)    | Disables the unused Expo authorization proxy with `disabledPaths`. Integration test runs in CI                                                                                                                 |
| monorepo-template | [#10](https://github.com/niway-dev/monorepo-template/pull/10) | Expo SDK 57 example with its own backend, and the `exp://` trusted origin. Different backend, same client steps                                                                                                |
| monorepo-template | [#18](https://github.com/niway-dev/monorepo-template/pull/18) | Removing the Expo plugin from a server-only pattern. Shows what depends on the `exp://` origin                                                                                                                 |

Status stays Draft. The two public repositories follow the same client steps, but neither was checked against this recipe step by step.

## Changelog

- 2027-01-01: First version, from rakoi-monorepo and monorepo-template. Steps 1, 2, 4, 5, 13 (the `expected_id` part) and the `expo-doctor` and lint checks were run in a scratch app from the SDK 57 template.
