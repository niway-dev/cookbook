# Move the toolchain to Bun

> Status: Draft, distilled from four migrations | Last verified: 2027-01-01 | Versions: Bun 1.5.0

Moves lint, format, type checks and unit tests to the tools built into Bun 1.5 (`bun lint`,
`bun fmt`, `bun check`, `bun test`), and measures the time saved.

## Problem

The checks of a Bun repository run on separate tools (oxlint, oxfmt, ESLint, Prettier, `tsc` per
workspace, Vitest). Each one starts its own process and loads its own config, and on a two-core
CI runner that startup is most of the time a pull request waits. In one monorepo, PR validation
took 5 to 7 minutes and almost all of it was Vitest and `tsc` starting in every workspace.

Signals that a repository has it:

- Bun is older than 1.5: `grep -rn '"packageManager"\|bun-version' package.json .github/workflows`
- The checks use other tools: `grep -nE '"(lint|format|check-types|test)[^"]*":' package.json apps/*/package.json packages/*/package.json`
- The PR check takes minutes, and lint, types or unit tests are most of it: open the last PR run and read the job times.

## Applies when

- The repository already uses Bun as its package manager.
- Its lint and format tools are oxlint and oxfmt, or ESLint and Prettier with rules Bun's linter
  covers. `bun lint` reads an existing `.oxlintrc.json` or ESLint config.

## Does not apply when

- The repository runs on Node or pnpm and does not plan to move. Moving the package manager is
  a different change.
- A test suite needs a runtime Bun does not emulate: the Cloudflare Workers runtime
  (`@cloudflare/vitest-pool-workers`), Vite-only features such as `import.meta.glob`, or a browser.
  Those suites stay where they are (see Stays out); the rest of the recipe still applies.

## Analysis

One binary replaces four tools, and its checker and test runner use every core. The four
migrations below saved minutes per pull request and lost no coverage.

- **Rejected: Biome.** A second toolchain next to Bun, with no type checker or test runner.
- **Rejected: keeping Vitest for unit tests.** It was the slowest step everywhere we measured,
  and `bun test --environment=jsdom --globals=vitest` runs the same files, `vi` included.
- **Rejected: fixing every existing lint or type error in the same change.** Too large to review.
  Existing errors get a ratchet instead (step 3).
- **Trap: `bun lint` on Bun older than 1.5 means `bun run lint`.** A `lint` script that calls
  `bun lint` then calls itself forever. Every script and hook runs a version guard first (step 2),
  and every call passes `--no-script`.
- **Trap: warnings do not fail `bun lint`.** Rules at warning level (the default for
  `no-debugger`) print and exit 0. The lint script passes `--max-warnings 0` (step 4).
- **Trap: the formatter disagrees with the old one.** `bun fmt` reformats files oxfmt accepted
  (56 files in one repository, most of them Markdown and JSON). The reformat goes in its own
  commit, checked to change no code (step 5).
- **Trap: files that other tools write.** release-please writes `.release-please-manifest.json`
  and `CHANGELOG.md` in its own layout, and the format check then fails every release pull
  request. They go in the formatter's ignore list (step 5).
- **Trap: `bun check` is stricter about ambient types.** Some packages need `"types": ["node"]`
  in their `tsconfig.json` (step 6).
- **Trap: Drizzle schema snapshots.** Bun prints `() => new Date()` as `() => new Date`, so
  snapshot tests of Drizzle schemas with date defaults fail under `bun test`
  ([oven-sh/bun#49624](https://github.com/oven-sh/bun/issues/49624)). Those snapshot files stay on
  Vitest until the fix lands (step 7).
- **Trap: tests that depend on timing or load real native modules.** They pass on Vitest by
  luck of scheduling and fail under `--parallel`. They are fixed in step 7, not skipped.

## Solution

Work in one pull request. The reformat commit (step 5) goes first in it, the rest after.

### 0. Record the baseline

- **Do:** On the default branch, time each check and count the tests:
  ```sh
  time bun run lint
  time bun run format:check   # or the repository's format check command
  time bun run check-types
  bun run test 2>&1 | tail -5   # note passed, skipped and failed per suite
  ```
  Then open the last green PR run and note the wall time of the PR check workflow.
- **Check:** The numbers are written in the pull request description under "Before".

### 1. Pin Bun 1.5.0 everywhere

- **Do:** Set `"packageManager": "bun@1.5.0"` in the root `package.json`, `bun-version: 1.5.0`
  in every workflow, `engines.bun` if present, and `@types/bun` to exactly `1.5.0`. Run
  `bun install` and commit `bun.lock` if it changed.
- **Check:** `grep -rn 'bun-version' .github/workflows | grep -v '1.5.0'` prints nothing, and
  `bun install --frozen-lockfile` reports no changes.

### 2. Add the version guard

- **Do:** Copy [require-bun.ts](./require-bun.ts) to `scripts/require-bun.ts`. Every script and
  git hook that calls `bun lint`, `bun fmt` or `bun check` runs `bun scripts/require-bun.ts &&`
  first.
- **Check:** `bunx bun@1.4.5 scripts/require-bun.ts; echo $?` prints the upgrade message and `1`.

### 3. Decide the ratchet

- **Do:** Run `bun lint --no-script .` and `bun check --no-script` on the default branch.
- **Check:** Both exit 0: no ratchet, go to step 4. If either reports errors this change will
  not fix, add a ratchet before going on: a script that counts diagnostics by rule and file,
  compares them with a committed baseline, and fails only when a count rises. Reference:
  [wachiman#287](https://github.com/niway-dev/wachiman/pull/287) (`scripts/ratchet.ts`). The
  ratchet's own tests pass, and a planted new error makes it exit 1.

### 4. Lint with `bun lint`

- **Do:** Root script: `"lint": "bun scripts/require-bun.ts && bun lint --no-script --max-warnings 0"`.
  Keep the existing `.oxlintrc.json` or ESLint config. Delete per-package `lint` scripts: the root
  one covers the repository.
- **Check:** `bun run lint` exits 0. Add `debugger;` to any source file: `bun run lint` exits 1.
  Revert it. Without `--max-warnings 0` this check exits 0, because `no-debugger` is a warning.

### 5. Format with `bun fmt`, in its own commit

- **Do:**
  1. Scripts: `"format": "bun scripts/require-bun.ts && bun fmt --no-script"` and
     `"format:check": "bun scripts/require-bun.ts && bun fmt --no-script --check"`. Keep
     `.oxfmtrc.json` (or the Prettier config).
  2. Add files other tools write to `ignorePatterns`: `CHANGELOG.md`,
     `.release-please-manifest.json`, generated route trees and lockfiles.
  3. Run `bun run format` and commit only the result, as `style: format with bun fmt`.
  4. In the next commit, add that commit's SHA to `.git-blame-ignore-revs`.
- **Check:** `bun scripts/same-code.ts HEAD~1 HEAD` (copy [same-code.ts](./same-code.ts) into
  the repository first, or run it from a checkout of this cookbook) reports every changed
  JavaScript and TypeScript file compiles to the same code and exits 0. Changed JSON and YAML
  files parse to equal values. `bun run format:check` exits 0.

### 6. Type check with `bun check`

- **Do:** In every workspace, replace `tsc --noEmit` with `bun check --no-script`. Add
  `"types": ["node"]` to a package's `tsconfig.json` when `bun check` asks for Node globals. Keep
  the `typescript` package where a tool still needs it: declaration emit (tsdown, `tsc -b`),
  `astro check`, `vue-tsc`.
- **Check:** `turbo run check-types --force` (or the repository's equivalent) exits 0. Add
  `const n: number = "x";` to any source file: the check exits 1. Revert it.

### 7. Test with `bun test`

- **Do:** For each suite:
  - No DOM: `bun test --parallel <dirs>`.
  - DOM (React components): `bun test --parallel --environment=jsdom --globals=vitest --preload <setup file>`,
    with the setup file the Vitest config used.
  - Fix what fails: mock native modules the tests loaded for real (for example `electron`),
    make timing-dependent tests wait for the event they check, and leave Drizzle snapshot files
    with date defaults on Vitest (see Analysis).
- **Check:** Passed and skipped counts per suite equal the baseline from step 0. Change one
  assertion to fail: the suite exits 1. Run the whole suite three times in a row: every run
  passes.

### 8. Point hooks and CI at the new commands

- **Do:** Git hooks (lefthook, lint-staged, husky) call `bun scripts/require-bun.ts && bun fmt --no-script {staged_files}`
  and the same for `bun lint`. CI runs the root scripts from steps 4 to 7.
- **Check:** A commit with a misformatted file is fixed by the pre-commit hook. The pull
  request's CI runs the new commands and passes.

### 9. Remove the old tools

- **Do:** Remove `oxlint`, `oxfmt` (or ESLint and Prettier), and `vitest` with its plugins from
  every `package.json`, unless a suite from Stays out still uses them. Delete the Vitest configs
  nothing uses.
- **Check:** `grep -rn '"oxlint"\|"oxfmt"\|"vitest"' --include=package.json . | grep -v node_modules`
  lists only what Stays out keeps. `bun install --frozen-lockfile` reports no changes.

### 10. Update the docs

- **Do:** Replace the old commands in `README.md`, `CONTRIBUTING.md`, `CLAUDE.md` or `AGENTS.md`
  and the CI docs. Say that contributors need `bun upgrade` to 1.5.
- **Check:** `grep -rn 'oxlint\|oxfmt\|vitest run\|tsc --noEmit' --include=*.md .` finds only
  history.

## New output

The same checks, on one tool, faster. Fill in the table in the pull request:

| Measure                           | Before | After |
| --------------------------------- | ------ | ----- |
| PR check wall time (CI)           |        |       |
| `lint` (local)                    |        |       |
| Format check (local)              |        |       |
| Type check (local)                |        |       |
| Unit and component tests (local)  |        |       |
| Tests passed / skipped, per suite |        |       |

Done when:

- Every suite passes with the same counts as the baseline.
- A planted failure fails each of lint, format, types and tests.
- `bun install --frozen-lockfile` on Bun 1.5.0 reports no changes.

## Stays out

- **Suites that need another runtime:** Workers runtime tests, suites that use Vite-only
  module features, API integration tests whose Vitest config sets up a database. They keep their
  Vitest config.
- **End-to-end tests:** Playwright stays.
- **App builds:** Vite, Astro, Electron and Wrangler builds are not part of this recipe.

## Applied in

| Repository     | Pull request                                                                                                     | Result                                                                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| yui-assistant  | [#404](https://github.com/niway-dev/yui-assistant/pull/404)                                                      | All steps. PR validation from 5 to 7 minutes down to 2 min 17 s; desktop test totals unchanged (3,171 passed)                    |
| admin-kit      | [#103](https://github.com/niway-dev/admin-kit/pull/103), [#107](https://github.com/niway-dev/admin-kit/pull/107) | Lint, format and types moved. Tests run under `bun test` except 14 Drizzle schema snapshots (the Date trap)                      |
| wachiman       | [#287](https://github.com/niway-dev/wachiman/pull/287), [#514](https://github.com/niway-dev/wachiman/pull/514)   | Format, lint and type jobs added with a ratchet (116 lint diagnostics, 155 type errors kept as the baseline); pin moved to 1.5.0 |
| rakoi-monorepo | In progress                                                                                                      |                                                                                                                                  |

## Changelog

- 2027-01-01: First version, from the four migrations above.
