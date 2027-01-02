# Start a native macOS menu-bar app in Swift

> Status: Draft | Last verified: 2027-01-01, partly (a scratch app built, tested and linted with the commands below; the click smoke test and the full verify script did not run) | Versions: Xcode 27.3 (build 27C47), Swift 6.4.4, SwiftPM tools version 6.2, macOS 15 deployment target, XcodeGen 2.46.0

Adds a native macOS app, written in Swift, that lives in the menu bar. The code is split into SwiftPM targets, one per layer, so the compiler rejects a layer that reaches into another. The project file is generated from a YAML spec, so it stays reviewable.

## Problem

A native macOS app grows into one target, and the layers blur. Three problems show up early:

- **The domain imports AppKit.** A rule that should be testing in a plain test target now needs a running app to test.
- **The project file drifts.** Xcode edits `project.pbxproj` by hand, and a merge conflict in it is hard to read.
- **Launch side effects run at the wrong time.** Code that touches the menu bar or the app's single-instance check runs before AppKit is ready, and it does nothing or fails only on some launches.

Signals that a repository has it:

- The app is missing: `ls apps/desktop-swift 2>&1 | head -1` prints "No such file or directory".
- No package layers: `grep -n "target(" apps/desktop-swift/Modules/Package.swift` prints nothing or one target.
- AppKit in the domain: `grep -rln "import AppKit" apps/desktop-swift/Modules` prints any domain file.

## Applies when

- The app is a macOS-only product, with a menu-bar item or a window, and it needs native APIs (global hotkeys, the menu bar, local files).
- The team writes the domain rules once and tests them without a UI.

## Does not apply when

- The app needs an iOS target too. This recipe covers macOS only; keep the shared rules in a package that both targets import.
- The team wants a cross-platform desktop app. Follow [the Tauri recipe](../desktop-tauri/) or [the Electron recipe](../desktop-electron/).

## Analysis

- **Rejected: one app target for everything.** Nothing stops the view from calling the database directly, and the tests then need the app to run. Separate SwiftPM targets make the layer rule a compile error: a target can import only the targets it lists as dependencies.
- **Rejected: a hand-edited Xcode project.** The YAML spec in `project.yml` is the source, and `xcodegen generate` writes the project. A conflict then lives in the spec, which is short, not in the generated file.
- **Rejected: the default 2-space `swift-format` indentation.** The code in this layout uses 4 spaces. The scratch run's lint flagged every line under the default. Set `indentation` to 4 and `lineLength` to 140 in `.swift-format`, and keep them.
- **Trap: AppKit side effects before launch finishes.** Menu-bar setup and the single-instance check belong in `applicationDidFinishLaunching`, reached through `NSApplicationDelegateAdaptor`. Putting them in `init` of the SwiftUI app runs too early on some launches.
- **Trap: a second copy of the app starts.** Set `LSMultipleInstancesProhibited` to `true` in `Info.plist`. A test host started by the test runner can fail with LaunchServices error 20 when its bundle identifier is not registered. Use a placeholder identifier for the test configuration until the app has a registered one.
- **Trap: `xcodebuild` reports "multiple matching destinations" on a Mac build.** Pass `-destination 'platform=macOS,arch=arm64'`. The scratch run printed the warning without `arch` and the error was gone with it.
- **Trap: a signing error on a plain build.** For a local build without a developer account, pass `CODE_SIGNING_ALLOWED=NO`. The scratch build succeeded with it.
- **Trap: simulator noise in build logs.** `xcodebuild` prints CoreSimulator "out of date" lines on a Mac-only build. They did not fail the build in the scratch run. Do not chase them.
- **Trap: `xcrun simctl list` or `xcodebuild -showsdks` can hang.** In the scratch run a listing hung and was killed. Run them with a timeout, and skip them when they are not needed.

## Solution

Run the steps in order. Work in one pull request.

### 0. Record the baseline

- **Do:** From the monorepo root, record the tools the steps use:
  ```sh
  xcodebuild -version
  swift --version
  xcodegen --version
  ls apps/desktop-swift 2>&1 | head -1
  ```
- **Check:** `xcodebuild -version` prints Xcode 27.3 or the version your team pins. `ls apps/desktop-swift` fails with "No such file or directory" if the app does not exist yet. Write the output in the pull request description under "Before".

### 1. Write the layered package

- **Do:** Create `apps/desktop-swift/Modules/Package.swift` with `swift-tools-version: 6.2`, platform `.macOS(.v15)`, and four targets: `SharedKernel` (shared value types), `<Feature>Domain` (rules, no imports of AppKit or SwiftUI), `<Feature>Application` (use cases that depend on the domain), and a test target for each. Each target lists only the targets below it as dependencies. Keep the app target (next step) out of the package.
- **Check:** `cd apps/desktop-swift/Modules && swift test` exits 0. Add `import AppKit` to a file in the domain target, and `swift build` fails with "no such module" or the dependency error. Remove the import.

### 2. Generate the app project from a YAML spec

- **Do:** Write `apps/desktop-swift/project.yml` for XcodeGen. Set the app target's `type: application`, `platform: macOS`, a deployment target of 15.0, the bundle identifier (a placeholder until the app is named), and `Info.plist` keys `LSUIElement: true` (no Dock icon for a menu-bar app) and `LSMultipleInstancesProhibited: true`. Add the package in `Modules` as a local dependency. Do not commit the generated `.xcodeproj`.
- **Check:** `cd apps/desktop-swift && xcodegen generate` exits 0 and writes the project. `/usr/libexec/PlistBuddy -c "Print :LSUIElement" <built app>/Contents/Info.plist` prints `true` after step 3.

### 3. Build the menu-bar app with the delegate

- **Do:** In `App/AppMain.swift`, declare the SwiftUI app with a `MenuBarExtra` using `.menuBarExtraStyle(.window)`, and attach an `NSApplicationDelegateAdaptor`. Put the single-instance check and any menu-bar setup that needs AppKit inside `applicationDidFinishLaunching` of that delegate.
- **Check:** `xcodebuild build-for-testing -project apps/desktop-swift/<App>.xcodeproj -scheme <App> -destination 'platform=macOS,arch=arm64' CODE_SIGNING_ALLOWED=NO SWIFT_TREAT_WARNINGS_AS_ERRORS=YES` exits 0 and writes the `.app`. The scratch build gave `CFBundleIdentifier` and `LSUIElement` as expected, with a placeholder identifier.

### 4. Enforce the format rules

- **Do:** Add `.swift-format` at the repository level with `indentation: 4` and `lineLength: 140`, and enable `OrderedImports`. Lint with strict mode, and fix the files it reports.
  ```sh
  swift format lint --strict --recursive apps/desktop-swift
  ```
- **Check:** The command exits 0. The scratch run had import-order and indentation errors before the config; after sorting the imports and setting indentation to 4 it exited 0.

### 5. Turn warnings into errors

- **Do:** Run the package tests with warnings as errors, and the app build with `SWIFT_TREAT_WARNINGS_AS_ERRORS=YES` (step 3).
  ```sh
  cd apps/desktop-swift/Modules && swift test -Xswiftc -warnings-as-errors
  ```
- **Check:** Both exit 0. Add an unused variable, and the test build fails. Remove it.

### 6. Run the verify gate

- **Do:** Put the steps 1, 4 and 5 commands in one script under `apps/desktop-swift/scripts/verify.sh`, and run it from the root. Keep the script short, so the pull request reviewer can read it in one pass.
- **Check:** `bash apps/desktop-swift/scripts/verify.sh` exits 0. This full run was not done for this recipe. The parts it calls were run one by one.

## New output

An `apps/desktop-swift` folder with a layered Swift package, a generated Xcode project for a menu-bar app with no Dock icon, and one lint and test gate that exits 0.

| Measure                        | Before  | After                         |
| ------------------------------ | ------- | ----------------------------- |
| `apps/desktop-swift` exists    | no      | yes                           |
| `swift test` in `Modules`      | not run | exit 0 (1 test, scratch)      |
| `xcodegen generate`            | not run | exit 0 (2.46.0)               |
| `xcodebuild build-for-testing` | not run | exit 0, no warnings as errors |
| `swift format lint --strict`   | not run | exit 0                        |
| Menu-bar click smoke test      | not run | not run here                  |
| `verify.sh` full run           | not run | not run here                  |

Done when:

- Step 1 rejects an AppKit import in the domain target.
- Step 2 gives `LSUIElement` `true` in the built app.
- Steps 4 and 5 pass on the full tree.

## Stays out

- **Signing, notarization and Sparkle updates.** They need a developer account, signing keys and an appcast feed, and they are a separate change. Sparkle's EdDSA key must never go in the repository.
- **The click smoke test.** Opening the menu-bar item and checking the window needs a script that drives the UI. It belongs in its own recipe once the app has a screen.
- **Global hotkeys.** The Carbon hotkey API is deprecated but still works inside the sandbox, and a newer API is not yet used. Decide on it in the feature that needs a hotkey.
- **The app's features.** The recipe gives the shell and the layers.

## Applied in

| Repository                             | Pull request | Result                                                                                            |
| -------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------- |
| Not applied in a public repository yet | (none)       | The steps come from a private template and from scratch runs. No public pull request has them yet |

Status stays Draft. The steps were checked in a scratch app, and no public repository applies them, so the recipe is not yet a second source.

## Changelog

- 2027-01-01: First version, written from a scratch app. No public repository applies it yet. Build, test, lint and project generation were run; the click smoke test and the full verify script were not.
