# Capture: turn a finished change into a recipe

Paste this into the session that made the change, once its pull request is merged and measured.

```text
Turn the change we just made into a recipe for the Niway Cookbook:
https://github.com/niway-dev/cookbook

Pull request(s): <links>

1. Read the cookbook's GUIDE.md and recipes/TEMPLATE.md. Follow the form exactly.
2. Check the cookbook's README.md first. If a recipe already covers this problem, do not write a
   new one: add this repository to its "Applied in" table, and propose step changes where ours
   differed.
3. Write the sections from what actually happened:
   - Problem: the symptom we started from and the command that shows it.
   - Analysis: the decisions, the alternatives we rejected and the traps we hit.
   - Solution: the steps in the order that worked. Every step gets a check we actually ran.
     Steps that were dead ends go in Analysis as traps, not in Solution.
   - New output: the before-and-after numbers we measured. Label any estimate.
   - Applied in: this repository and pull request, with the result.
4. Keep it public-safe: no secrets, account or team IDs, personal spending, client names,
   unreleased product plans or links to private repositories.
5. Set Status to Draft and open a pull request to the cookbook with the recipe and a new row in
   the README index.
```
