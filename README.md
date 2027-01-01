# Niway Cookbook

Proven recipes for engineering changes. Each recipe turns a problem we already solved into fixed
steps, so the next time the work goes straight from the problem to the result:

```
Problem  ->  Solution (the recipe's steps)  ->  New output (measured)
```

The analysis is done once, when the recipe is written. Whoever runs it, a person or an agent,
follows the steps and checks, and does not redesign the solution.

## Recipes

### Change: move an existing project to something better

| Recipe                                                       | Use it when                                                                                                         | What you get                                                                                       | Status |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------ |
| [Move the toolchain to Bun](./recipes/change/bun-toolchain/) | Lint, format, type checks or unit tests run on oxlint, oxfmt, ESLint, Prettier, `tsc` or Vitest in a Bun repository | The same checks on Bun's built-in `lint`, `fmt`, `check` and `test`, with CI time before and after | Draft  |

### Start: build a new project on a stack

Coming next: the stack recipes (fullstack Hono + oRPC, Convex, Expo, Electron, Tauri, Swift).

## Use a recipe

Paste [prompts/cook.md](./prompts/cook.md) into your agent with one or two sentences about the
problem. It picks the recipe, checks that it applies, runs the steps in order and reports the new
output.

## Add a recipe

When a change worked and could be repeated in another repository, it becomes a recipe. Read
[GUIDE.md](./GUIDE.md), start from [recipes/TEMPLATE.md](./recipes/TEMPLATE.md), or paste
[prompts/capture.md](./prompts/capture.md) into the session that made the change.

## License

[Apache License 2.0](./LICENSE). Copyright 2027 Niway S.A.C.
