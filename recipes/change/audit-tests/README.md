# Keep a small end-to-end suite that proves what matters

> Status: Draft, distilled from audits in three public repositories | Last verified: 2027-01-01 | Versions: Bun 1.5.0 (for the inventory script only; the steps use the repository's own test runner)

Cuts a test suite down to end-to-end tests that prove the critical flows and the failures that hurt, and removes the unit, type and mock tests that only restate the code, so the suite runs faster and a failure means something.

## Problem

A suite can grow to thousands of tests that pass no matter what users experience. Many of them call an internal function, check a type, or check a mock against itself. They make the run slower, and they do not prove that a user can still pay, sign in or see their own data. When a real flow breaks, the suite may stay green, because nothing enters through the place a user enters.

In one monorepo, the full run passed 12,672 tests across 12 packages. The audit removed about 218 tests that could not fail or repeated another layer, and added 31 tests for three high-severity paths that had no unmocked coverage: redaction in exported files, native permissions, and the cookie rewrite of the auth proxy.

Signals that a repository has it:

- Many unit test files with mocks, and few e2e tests: `bun <cookbook>/recipes/change/audit-tests/test-inventory.ts .` prints the count of files, test calls and mocks per kind.
- Type assertions in test files: `grep -rlE "expectTypeOf|assertType" --include="*.test.*" --include="*.spec.*" .` lists them.
- Real waits in tests: `grep -rnE "setTimeout\(|sleep\(" --include="*.test.*" --include="*.spec.*" .` lists them; the inventory counts them in the timers column.
- The full run takes minutes, and the slowest files are unit files: see step 0.

## Applies when

- The repository has tests that are slow, or many and mostly unit tests, and the owner wants a suite that proves more with fewer tests.
- The product has an entry point a test can drive: a browser page, an HTTP API, a CLI command, or a package's public API.

## Does not apply when

- The repository's own rules require unit tests or a coverage threshold. Step 1 stops here and asks the owner. Do not delete unit tests against such a rule.
- A published package has complex types guarded by type tests. Ask the owner first; the type tests are not deleted by this recipe without that answer.
- The repository has no end-to-end setup and the owner has not approved adding one. Propose the smallest setup that fits (a browser runner for a web app, a request-level test for an HTTP API, a process runner for a CLI) and wait for the answer.

## Analysis

The measure is which failures the suite catches, not how many lines it runs. Coverage counts lines that ran, and a test can run a line and still miss the bug in it. The same audit that removed the trivial tests also found that the riskiest paths had no test at all, so a coverage number would have pointed at the wrong tests.

- **Rejected: deleting tests to hit a coverage or count target.** It removes the tests that are easy to write, not the ones that catch failures. Decide from the table in step 2.
- **Rejected: deleting every unit test at once.** Each unit test is the only record of what it protects. It goes only after its failure is proven by an end-to-end test, or the owner accepts the loss (steps 5 and 6). Delete in batches, one commit per folder, so each batch can be reviewed and reverted.
- **Rejected: speeding the run by raising timeouts or adding retries.** A retry hides a flaky test, and a longer timeout hides a slow one. Record each test that passes only on retry, and fix it or report it.
- **Trap: a test that looks like junk can be the only guard.** A stylesheet check in jsdom has no layout engine to fail on. One audit kept such checks, because no behavioural test could catch the same failure at comparable cost, and wrote down why. Step 6 requires a reason for every deletion, and names the test that still guards the behaviour.
- **Trap: a test that fails on the main branch is not a reason to delete.** It is either a product bug or a flaky test. One audit left a failing test untouched and reported it. Step 6 says the same.
- **Trap: a test can pass while the behaviour is broken.** Only a break shows it. Step 5 breaks each new end-to-end test on purpose once, and requires it to fail.
- **Trap: a "flaky" failure can be a leak from an earlier test.** A service that a test builds and never stops keeps a timer alive, and the timer writes into a later test on a slower machine. The fix was to stop every service in `afterEach`, not to add a wait. Step 4 requires cleanup for anything a test creates.
- **Trap: grouping tests can leak state between them.** Sharing workers (Vitest `isolate: false`) let a rate limiter and a module mock carry over into other files, and the fix was per-test isolation plus a test that runs in any order. Step 8 runs the suite shuffled before the change is accepted.
- **Trap: a parallel run cannot be shorter than its slowest file.** One repository's run stayed at about 45 seconds until the 235-test file that held it was split into four; then it took about 27 seconds. Step 7 checks the slowest file first.
- **Trap: a speed-up that saves nothing measurable is noise.** Step 7 undoes it.

Grouping options, with the risk to check:

| Cost that repeats                                      | Improvement                                                                                  | Risk to check                                                     |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Starting the app or server per file                    | Start it once for the whole run                                                              | State left in memory                                              |
| Logging in per test                                    | Log in once per role and reuse the session (Playwright: a setup project with `storageState`) | Tests that log out or change permissions need their own session   |
| Creating and migrating the database per file           | Migrate once; give each test its own user or tenant                                          | Tests that count all rows                                         |
| Many short tests repeating the same long path          | One test per flow, with named steps (Playwright: `test.step`)                                | An early failure hides later steps; keep separate flows separate  |
| Independent files running one by one                   | Run them in parallel, or split them across CI machines                                       | Shared accounts, ports or records                                 |
| Pure logic tests paying for a browser-like environment | Run them in a plain Node environment (a separate Vitest project)                             | A test that needs the DOM fails there; keep it in the DOM project |

## Solution

### 0. Record the baseline

- **Do:** The inventory script is [test-inventory.ts](./test-inventory.ts).
  1. Run the full suite with its exit code and time: `time bun run test; echo "exit=$?"` (or the repository's test command).
  2. Run the inventory from a checkout of this cookbook: `bun <cookbook>/recipes/change/audit-tests/test-inventory.ts .` in the repository root.
  3. Get the slowest files from the runner's own report: Vitest `--reporter=json --outputFile=<file>`, Playwright `--reporter=json`. Sort the files by duration and keep the ten slowest.
  4. Keep the output of steps 1 to 3 in a scratch file outside the repository.
- **Check:** The exit code is 0 or a known failure is named, and the inventory prints a row for each of `e2e`, `integration`, `unit` and `type`. The numbers are in the pull request description under "Before".

### 1. Check the gates

- **Do:** Read `CLAUDE.md`, `AGENTS.md` and `CONTRIBUTING.md`, and the test configuration for a coverage threshold. List the published packages that ship type tests.
- **Check:** `grep -rniE "unit test|coverage threshold|coverage:|thresholds" CLAUDE.md AGENTS.md CONTRIBUTING.md vitest.config.* jest.config.* 2>/dev/null` prints no rule that requires unit tests or a threshold. If it prints one, or a published package has type tests, stop before step 6 and ask the owner. Steps 2 to 5 may still run.

### 2. List what must be proven

- **Do:** For each critical flow, read its entry point (the route, the command, or the public function) and write one row per flow. Add a row for each failure that would hurt: lost money or data, wrong access, silent corruption, a broken third-party contract. Use the docs, the code, and the assertions of the unit tests you might delete. Test names mislead, so read what is asserted.

  | Flow or failure     | E2e test today                | Action                              |
  | ------------------- | ----------------------------- | ----------------------------------- |
  | `<what goes wrong>` | `<file>::<test name>` or none | keep / add / deepen / owner decides |

  Use **owner decides** when an end-to-end test cannot reach the failure at a reasonable cost. Write what would be lost, and keep the current test until the owner answers.

- **Check:** Every money, data or access flow has at least one failure row. Each cell that names a test shows a match: `grep -rn "<test name>" <file>` prints the line.

### 3. The owner approves the table

- **Do:** Post the table in the pull request or the thread, with the list of unit and type test files that each row would let you delete. Then stop. Do not run steps 4 to 9 until the owner answers.
- **Check:** The owner's approval is in the thread or the pull request, and it names the table. If a run cannot wait for the owner, it stops here and reports the table.

### 4. Add or deepen the end-to-end tests

- **Do:** For each row marked add or deepen, write a test that enters where a user or caller enters (browser, HTTP request, CLI command, public package function), against the real database and services the repository controls. Check the final result, not only that the page loaded: the order exists, the amount is right, the other user cannot open it. Fake only third parties the repository does not control, at the network edge. Each test creates its own data with unique names and stops everything it starts in `afterEach`. Wait for a visible condition, not a fixed sleep. Find elements by role or label.
- **Check:** The new tests pass with the repository's runner: `bun run test -- <file>` (or `bunx playwright test <file>`) exits 0.

### 5. See each new test fail once

- **Do:** For each new or deepened test, break the behaviour it protects on purpose, with one small change in the production code (for example, skip the permission check, or flip the sign of an amount). Run that test. Then undo the change and check that only the intended change is left.
- **Check:** The test fails with a message about that behaviour. After the undo, `git diff --stat` shows no change to the production file, and the test passes. If the test still passes while the behaviour is broken, it does not protect it: deepen it and repeat this step. Record the break and the failure message in the pull request.

### 6. Delete what the table covers

- **Do:** Delete only the tests in rows marked covered, in one commit per folder. A delete must name the test that still guards the behaviour (`file::test name`). Also delete the mocks, helpers, test-only exports, scripts and dependencies that only those tests used.

  | Pattern                                                                        | Delete when                                                                                | Keep when                                                                    |
  | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
  | Unit test of an internal function or component                                 | Its failure has an end-to-end test (step 4) or the owner accepted the loss                 | It is the only guard of a behaviour no other test reaches at comparable cost |
  | Type test (`expectTypeOf`, `assertType`) on a value the compiler already types | The value does not come from outside (JSON, an API, `any`), and step 1 raised no objection | The value comes from outside, or the package publishes those types           |
  | Test with no assertion, or one that compares a constant with itself            | Always                                                                                     | Never                                                                        |
  | Test that restates the implementation or an inventory of constants             | Another test fails on the same change                                                      | It is the only guard, and the reason is written in the pull request          |
  | Same flow with other data                                                      | The remaining test covers the riskiest data                                                | The data differ in a way that changes the code path                          |
  | Test that checks removed code stays removed                                    | It does not guard a closed security hole                                                   | It guards a closed security hole                                             |

  Keep a test that guards a secret or personal data, a public contract, a data-transforming migration, or a time-dependent rule (with a fake clock) whatever the table says.

- **Check:** Every deleted test has a surviving guard in the pull request. `git diff --stat` lists only test, helper and config files, and no production file. Any test that fails on the main branch is not deleted: record it as a product bug or a flaky test (see Analysis).

### 7. Group the slow setup

- **Do:** Apply the groupings from the Analysis table only where step 0 shows the cost. Start the server or the database once per run. Log in once per role. Split the slowest file before anything else when a parallel run waits on it. Share workers (Vitest `isolate: false`) only after step 8 passes with that setting. After each grouping, run the full suite and keep the change only if its time drops.
- **Check:** The full run is faster than the step 0 time, measured three times each (the spread of the three runs is the noise). A grouping that does not beat the noise is undone.

### 8. Run in another order

- **Do:** Run the full suite three times in a row. Run it shuffled where the runner supports it (Vitest `--sequence.shuffle`; Bun `--randomize`). Run each changed file alone once.
- **Check:** All runs exit 0 with the same pass count. A file that passes alone and fails in the full run shares state with another file: fix the sharing or report it.

### 9. Report

- **Do:** Fill in the table in New output, list each end-to-end test added with the failure it catches, each deleted test with its surviving guard, the **owner decides** rows, the bugs found, and what was not run. Open the pull request under the repository's own rules.
- **Check:** The pull request has the before and after numbers from steps 0 and 8, and every row of the step 2 table has an action that appears in the pull request.

## New output

The same behaviour proven by fewer, deeper end-to-end tests, in less time. Fill in the table in the pull request:

| Measure                                      | Before | After |
| -------------------------------------------- | ------ | ----- |
| Full suite wall time (median of 3)           |        |       |
| Suite exit code                              |        |       |
| Test files, by kind (inventory)              |        |       |
| Test calls, by kind (inventory)              |        |       |
| Mocks in unit tests (inventory)              |        |       |
| Slowest file, in seconds                     |        |       |
| End-to-end tests and the failures they catch |        |       |

Done when:

- The full run exits 0 and its time is below the step 0 time.
- Every new or deepened end-to-end test was seen failing once (step 5).
- Every deleted test names its surviving guard (step 6).
- Every bug found is reported, not fixed in the same change, unless the owner asked for the fix.

## Stays out

- **Type tests of published packages whose types are complex:** the owner decides, step 1 stops for them.
- **Coverage targets:** this recipe does not aim at a percentage. Coverage may fall, and the table in step 2 decides what stays.
- **Load and performance tests:** they have their own runs and are not counted here.
- **Production code changes to make it testable:** if a flow cannot be reached from its entry point without a refactor, the row is **owner decides**, not a code change.
- **Third-party services:** they are faked at the network edge, and their own tests are not in scope.

## Applied in

| Repository   | Pull request                                                                                                      | Result                                                                                                                                                                                                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| kaipu-record | [#806](https://github.com/niway-dev/kaipu-record/pull/806)                                                        | Steps 2 to 6 in seven batches: 87 test files changed, about 218 trivial or duplicate tests removed, 31 added for three gaps, 0 production lines changed. 12,672 tests passed on the pre-rebase tree. Wall time was not recorded                                                          |
| kaipu-record | [#186](https://github.com/niway-dev/kaipu-record/pull/186)                                                        | Step 6 only: three tests that could not catch the failure they named were deleted, with a table of the reason for each. 21 lines removed, 0 added, 1,221 tests pass                                                                                                                      |
| kaipu-record | [#832](https://github.com/niway-dev/kaipu-record/pull/832)                                                        | Step 7: four viewport checks in one end-to-end test with four steps. The desktop end-to-end job took 216 s against 351 s (-38.5%) in one CI run; the same pull request also removed a duplicate type check and a repeated install                                                        |
| kaipu-record | [#833](https://github.com/niway-dev/kaipu-record/pull/833)                                                        | Step 7: 181 pure logic files moved to a Node project, with the same 12,480 tests listed. Summed over three CI shards, environment time fell from 487.8 s to 324.2 s (-34%)                                                                                                               |
| admin-kit    | [#106](https://github.com/niway-dev/admin-kit/pull/106)                                                           | Steps 7 and 8: shared workers with per-test isolation, a plain password hasher in tests, and one redundant declaration test removed. CPU time fell about 35% on a loaded host (116 to 132 s down to 79 to 84 s); the CI wall time was not yet measured when the pull request was written |
| wachiman     | [#560](https://github.com/niway-dev/wachiman/pull/560) and [#561](https://github.com/niway-dev/wachiman/pull/561) | Step 7: a parallel local run took 226.6 s serial, 44.6 to 45.3 s parallel. Splitting the slowest file (235 tests) into four took it to 27.3 to 27.5 s. Measured on one 16-core laptop, not in CI                                                                                         |

Status stays Draft: these pull requests applied parts of the method, and none ran these steps as written.

## Changelog

- 2027-01-01: First version, distilled from the team's test-audit method and the public pull requests above.
