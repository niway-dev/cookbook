# Writing a recipe

A recipe is a change we made once, written so that the next time nobody has to think about the
solution again. This guide says when a change deserves a recipe, the one form every recipe has,
and the rules that keep its steps fixed.

## Two ways through the same problem

Writing a recipe is triage of a change that already happened:

```
Problem  ->  Analysis  ->  Solution  ->  New output
```

Running a recipe skips the analysis, because the recipe already holds it:

```
Problem  ->  Solution  ->  New output
```

That is the whole point. Time goes into execution, not into finding a solution again.

## When a change becomes a recipe

Write one when all of these are true:

1. The change is done and merged, and you measured its result.
2. Another repository could need the same change. A fix that only makes sense in one codebase
   stays in that codebase's docs.
3. You can name the signal that tells someone they have the problem (a slow job, a tool
   version, a file that exists).

If a recipe for the problem already exists, do not write a second one. Add your repository to
its "Applied in" table, and open a change to its steps if they did not fit.

## The form

Every recipe is a folder under `recipes/start/` (build something new) or `recipes/change/`
(improve something that exists), with a `README.md` in the form of
[recipes/TEMPLATE.md](./recipes/TEMPLATE.md) and any script its steps run. The sections, in
order:

| Section                            | What it holds                                                                                                        |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Problem                            | What happens, why it matters, and the signals that show a repository has it, with the command that shows each signal |
| Applies when / Does not apply when | The conditions that decide, before any step runs                                                                     |
| Analysis                           | Why this solution: the alternatives rejected and the traps already found. Written once; readers do not redo it       |
| Solution                           | Numbered steps. Each step says what to do and how to check it worked                                                 |
| New output                         | What the repository has at the end, and the before-and-after table to fill in                                        |
| Stays out                          | What the recipe does not move, and why                                                                               |
| Applied in                         | Every repository where it ran, with the pull request and the measured result                                         |
| Changelog                          | Every change to the steps, with the date and the reason                                                              |

## Rules that keep the steps fixed

1. **Every step has a check.** A command and the result it must give. A step that cannot be
   checked is advice, and advice goes in Analysis.
2. **Step 0 is always a baseline.** Record the numbers the New output will be compared with
   before touching anything.
3. **Steps run in order, and none is skipped.** A step that does not apply to a repository is
   marked "not applicable" in the pull request with the reason, not silently dropped.
4. **When a check fails in a way the recipe does not cover, stop.** Report what happened. Do not
   improvise a fix inside the run: the fix becomes a change to the recipe, so the next run has it.
5. **Steps change only through a pull request to this repository,** with a Changelog line that
   names the repository where the old step failed.
6. **Numbers come from real runs.** A New output without measurements is not a result. An
   estimate is labelled as one.
7. **Nothing private.** This repository is public. No secrets, account or team IDs, personal
   spending, client names, or unreleased product plans. Link public pull requests only.

## Status

- **Draft:** applied once, in the repository it came from.
- **Proven:** applied at least twice by following the steps as written.

## Writing style

English, plain words, short sentences. Name the concrete file, command and result. Say what
happens and why, not "consider" or "ensure".
