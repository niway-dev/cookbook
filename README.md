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

| Recipe                                                                                 | Use it when                                                                                                         | What you get                                                                                       | Status |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------ |
| [Move the toolchain to Bun](./recipes/change/bun-toolchain/)                           | Lint, format, type checks or unit tests run on oxlint, oxfmt, ESLint, Prettier, `tsc` or Vitest in a Bun repository | The same checks on Bun's built-in `lint`, `fmt`, `check` and `test`, with CI time before and after | Draft  |
| [Add StyleX to a Vite app](./recipes/change/add-stylex/)                               | A Vite or TanStack Start app in a Bun monorepo needs a typed style system and a shared UI package                   | StyleX wired into the app and a source-shipped UI package, with CSS layers and guard tests         | Draft  |
| [Move from Tailwind to StyleX, screen by screen](./recipes/change/tailwind-to-stylex/) | An app styled with Tailwind should move to StyleX without a big-bang rewrite                                        | StyleX beside Tailwind, one screen per pull request, then Tailwind removed with a leftover check   | Draft  |
| [Audit tests: keep a small end-to-end suite](./recipes/change/audit-tests/)            | The suite is slow, or large and mostly unit, type and mock tests                                                    | Fewer, deeper end-to-end tests that prove the critical flows, each seen failing once               | Draft  |

### Start: build a new project on a stack

| Recipe                                                                             | What you get                                                                            | Status |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------ |
| [Full-stack app on Hono and oRPC](./recipes/start/fullstack-hono-orpc/)            | Web app and API on Cloudflare Workers, one contract, proxied session. The default stack | Draft  |
| [Backend service on Hono and oRPC](./recipes/start/service-only-hono/)             | One API Worker shared by several products, with a CORS allowlist                        | Draft  |
| [Full-stack app on Elysia and Eden Treaty](./recipes/start/fullstack-elysia-eden/) | Web app and Elysia API with types shared through Eden                                   | Draft  |
| [Full-stack app on TanStack Start and Convex](./recipes/start/fullstack-convex/)   | Web app with realtime product data in Convex, sign-in kept on Postgres                  | Draft  |
| [Expo app](./recipes/start/mobile-expo/)                                           | Expo SDK 57 app in a Bun and Turborepo monorepo, with dev builds and Better Auth        | Draft  |
| [Electron desktop app](./recipes/start/desktop-electron/)                          | Electron app with a typed IPC contract, a pinned data folder and a tray icon            | Draft  |
| [Tauri 2 desktop app](./recipes/start/desktop-tauri/)                              | Tauri 2 app with React, Rust-owned SQLite and typed commands                            | Draft  |
| [Native macOS menu-bar app](./recipes/start/desktop-swift/)                        | Swift menu-bar app split into layered SwiftPM targets, generated with XcodeGen          | Draft  |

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
