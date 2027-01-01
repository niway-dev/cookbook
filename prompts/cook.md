# Cook: run a recipe

Paste this into your agent, in the repository to change, and fill in the problem.

```text
Run a recipe from the Niway Cookbook: https://github.com/niway-dev/cookbook

Problem: <one or two sentences about what happens in this repository>

1. Read the cookbook's README.md and pick the recipe whose Problem matches. If none matches,
   stop and say so. Do not design a solution of your own.
2. Read the whole recipe. Check this repository against "Applies when" and "Does not apply
   when". If one does not hold, stop and tell me which.
3. Run step 0 and record the baseline numbers.
4. Run the steps in order. Do not start a step until the previous step's check passes. Mark a
   step that does not apply as "not applicable" with the reason; never skip one silently.
5. If a check fails in a way the recipe does not cover, stop and report the command, its output
   and the step. Do not improvise a fix.
6. Finish with the recipe's "New output" table filled in with measured numbers, and open the
   pull request with it. Link the recipe in the pull request description.
7. If anything in the recipe did not fit this repository, list it at the end, so the recipe can
   be changed.
```
