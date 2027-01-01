# Add StyleX to a Vite app in a Bun monorepo

> Status: Draft, distilled from public pull requests | Last verified: 2027-01-01 (from the sources; the steps were not run) | Versions in the sources: Bun 1.3.4 and 1.5.0, StyleX 0.19.2, Vite 7.3.8, Base UI 1.10

This recipe sets up StyleX in a Vite or TanStack Start app, with a shared UI package that the apps import as source. Components get their styles from StyleX, and two guard tests catch the failures that otherwise look like a working build.

## Problem

StyleX has three parts, and each one fails without an error. The PostCSS plugin writes the CSS for a file only when that file matches its `include` globs. The Babel plugin must compile each file with the same options as the CSS, or the class names in the JavaScript and the CSS differ. And a global rule without a layer beats every StyleX style. When one of these is wrong, the build and the type check still pass, and the page shows the components without their styles.

Signals that a repository has the problem, or is about to:

- The app has no StyleX packages: `grep -c '@stylexjs' package.json apps/*/package.json packages/*/package.json` prints 0 for every file.
- A folder with StyleX files is outside the globs: `grep -rl 'stylex.create' packages --include='*.ts' --include='*.tsx' | grep -v __tests__` lists a folder that the `include` line of `apps/*/postcss.config.cjs` does not name.

## Applies when

- The app runs on Vite, with `@vitejs/plugin-react` or an equivalent (the sources use Vite 7: a TanStack Start app, a Hono app built with Vite, and an Electron renderer built with electron-vite).
- The repository is a Bun workspace. The shared packages pin the StyleX versions in the workspace `catalog`.
- Components live in one shared package that the apps import as source.

## Does not apply when

- The build is not Vite. Webpack, Next.js and other bundlers were not tested in any source. The two StyleX plugins exist for them too, but the steps here are not checked there.
- The shared package has to work in consumers that do not run your build. Build the CSS once, then ship it. The admin-kit package does this: a small build plugin compiles StyleX into one `admin.css`, and consumers import it and set up nothing (see [the admin panel PR](https://github.com/niway-dev/admin-kit/pull/3)).
- The app already uses Tailwind and you want to move off it. Follow the [Tailwind to StyleX recipe](../tailwind-to-stylex/). It runs steps 1 to 4 of this one first, and keeps Tailwind working next to StyleX.

## Analysis

- **Rejected: `@stylexjs/unplugin`.** It finds the StyleX packages from the directory where the build starts, and it shares rules through a global. The output then depends on where the command was run. admin-kit wrote its own plugin of about 100 lines for this reason. Vite apps do not need it: the two official plugins, the Babel plugin and the PostCSS plugin, cover the job (the sources use them directly).
- **Rejected: a community Vite plugin.** The Kaipu stage 0 pull request ([StyleX stages 0 and 1](https://github.com/niway-dev/kaipu-record/pull/212)) used only the official pieces, and its measured pipeline was the one this recipe copies.
- **Rejected: a second stylesheet built inside the shared package.** A package that ships its own Tailwind build duplicates the utilities the app already has. Kaipu measured about 52 KB of duplicate render-blocking CSS from this, and its responsive classes lost to the later copy (see [the package stops shipping a second Tailwind build](https://github.com/niway-dev/kaipu-record/pull/214)). The package ships source, and the app's build writes the one CSS file.
- **Trap: a folder outside the `include` globs renders unstyled, and the build stays green.** Step 7 catches it with a test. The rakoi PostCSS config says so in its comment.
- **Trap: the PostCSS scanner reads generated files too.** Its globs must cover StyleX sources only. Generated files such as `routeTree.gen.ts` make the scan fail (the Kaipu stage 0 and 1 pull request, linked above, records this). Use `src/**/*.{ts,tsx}` and the shared package's `src`, and exclude `__tests__`.
- **Trap: a formatter can drop a glob.** In one Kaipu change, a formatter collapsed the config line and removed the tokens glob. The sheet then used hashed variables without defining them. Step 7 catches this.
- **Trap: every transform must agree on its options.** Babel in Vite, Babel in Vitest and the PostCSS scanner read one options object, with `dev: false`. If one of them says `dev: true`, the class names differ: dev renders unstyled while production works.
- **Trap: a token import path must end in `.stylex`.** The Kaipu compiler refused `@kaipu/tokens/stylex` and accepted `@kaipu/tokens/kaipu.stylex`. Give each token module a `.stylex` name in its import path.
- **Trap: an unlayered global rule beats every StyleX style.** Put global rules in `@layer reset`, and declare `@layer reset;` before anything else in the stylesheet. A rule outside a layer wins over all component styles in the app.
- **Trap: two copies of React or Base UI break hooks.** Both Vite and Vitest need `resolve.dedupe` for `react`, `react-dom` and `@base-ui/react`. The rakoi web app has the same list in both configs.
- **Trap: Bun's test runner has no Vite pipeline.** `bun test` does not run the Babel plugin, so StyleX styles throw or come out without classes. Step 8 preloads a compiler. Its cache key must include every `*.stylex.*` file, because StyleX reads those at compile time and inlines their values into the importers (the admin-kit bun test pull request, linked in Applied in, builds its cache key this way).
- **Cost: the wiring alone adds CSS to every page.** The rakoi wiring added about 40 KB of uncompressed StyleX CSS to every page before any screen used it, because the scanner picks up every component under the globs. Kaipu measured one sheet of 973 rules, 56 KB raw and 11 KB gzipped. That is one run on the author's machine. The claim that every route loads the whole sheet was not checked by splitting it.

## Solution

Work in one pull request. Step 0 goes in its description.

### 0. Record the baseline

- **Do:** On the default branch, build the app and record the size of each CSS and JavaScript file in its `dist` folder, raw and gzipped:
  ```sh
  bun run build --filter <app>
  for f in apps/<app>/dist/client/assets/*.{css,js}; do echo "$f $(wc -c < "$f") gzip $(gzip -c "$f" | wc -c)"; done
  ```
  Take screenshots of the public pages at 1280 and 390 px, light and dark, from the production build with stubbed API responses. Record the test counts with `bun run test`.
- **Check:** `bun run build --filter <app>` exits 0, and the numbers and screenshots are in the pull request under "Before".

### 1. Pin the StyleX packages in the workspace catalog

- **Do:** In the root `package.json`, under `workspaces.catalog`, add `@stylexjs/stylex`, `@stylexjs/babel-plugin` and `@stylexjs/postcss-plugin` at one version. The sources use 0.19.2. In each package that uses them, write `"catalog:"` as the version.
- **Check:** `grep -rn '"@stylexjs/' package.json apps/*/package.json packages/*/package.json` shows `catalog:` for every package, and `bun install --frozen-lockfile` exits 0.

### 2. Write the shared StyleX options once

- **Do:** Create `packages/<ui>/stylex.options.cjs`, where `<ui>` is the shared package folder. The rakoi version is this:
  ```js
  const stylexOptions = {
    dev: false,
    runtimeInjection: false,
    styleResolution: "property-specificity",
    treeshakeCompensation: true,
    unstable_moduleResolution: { type: "commonJS", rootDir: __dirname },
  };

  module.exports = { stylexOptions };
  ```
  Each app gets its own `stylex.options.cjs` that spreads these options. It adds an `aliases` entry for its `@/*` path, because the StyleX resolver does not read the tsconfig `paths`.
- **Check:** `bun -e "console.log(require('./packages/<ui>/stylex.options.cjs').stylexOptions.dev)"` prints `false`.

### 3. Wire each app: Babel for Vite and Vitest, PostCSS for the stylesheet

- **Do:** In each app:
  1. `vite.config.ts` passes the Babel plugin to the React plugin. Use the resolved path, because Vite can start from the repository root:
     ```ts
     const stylexBabel = [
       require.resolve("@stylexjs/babel-plugin"),
       stylexOptions,
     ];
     viteReact({ babel: { plugins: [stylexBabel] } });
     ```
  2. `vitest.config.ts` passes the same entry to `react({ babel: ... })`.
  3. `babel.config.cjs` holds the TypeScript and React presets and the StyleX plugin with the same options. Only the PostCSS scanner reads this file.
  4. `postcss.config.cjs` runs the scanner, with the globs for this app and the shared package:
     ```js
     "@stylexjs/postcss-plugin": {
       ...stylexOptions,
       cwd: __dirname,
       include: ["src/**/*.{ts,tsx}", "../../packages/<ui>/src/**/*.{ts,tsx}"],
       exclude: ["**/__tests__/**"],
       useCSSLayers: true,
     },
     ```
  The rakoi files are [postcss.config.cjs](https://github.com/niway-dev/rakoi-monorepo/blob/main/apps/rakoi-web/postcss.config.cjs) and [vite.config.ts](https://github.com/niway-dev/rakoi-monorepo/blob/main/apps/rakoi-web/vite.config.ts).
- **Check:** `bun run build --filter <app>` exits 0, and the app's test command passes a test that renders one StyleX component and expects its class to start with `x` (rakoi's wiring test does this).

### 4. Declare the layers and load the stylesheet

- **Do:** The app's `src/index.css` starts with `@layer reset;`, then `@import`s the shared stylesheet, then puts the global rules inside `@layer reset { ... }`, and ends with `@stylex;`. The rakoi file is [index.css](https://github.com/niway-dev/rakoi-monorepo/blob/main/apps/rakoi-web/src/index.css).
- **Check:** `grep -n '^@layer reset;\|^@import\|^@stylex;' apps/<app>/src/index.css` lists `@layer reset;` first, then the `@import` lines, then `@stylex;`. Step 7 checks the rest.

### 5. Define the tokens

- **Do:** Pick one of the two forms the sources use:
  - **CSS variables (rakoi):** `stylex.defineConsts` holds strings like `"var(--primary)"`. The variables are set in plain CSS, and the dark theme is a class. One set of names then serves global CSS and StyleX.
  - **Literal values (Kaipu):** the token file holds literal values, and `stylex.createTheme` builds each other theme. A misspelled token is a compile error, not an invisible style.

  For new work, the StyleX API for theme variables is `defineVars`, with `createTheme` for each theme. Illustrative shape:

  ```ts
  import * as stylex from "@stylexjs/stylex";

  export const vars = stylex.defineVars({
    primary: "#1e6f8a",
    background: "#0b0f12",
  });

  // Overrides the same keys. Apply the class on an ancestor element.
  export const lightTheme = stylex.createTheme(vars, {
    primary: "#0e5a70",
    background: "#ffffff",
  });
  ```

  No source repository used `defineVars` verbatim. The two forms above are what the sources ran.

- **Check:** `bun run check-types` exits 0. Change one token name in a style to a name that does not exist, and the type check exits 1. Revert it.

### 6. Ship the shared package as source

- **Do:** In `packages/<ui>/package.json`, set `"exports"` to the TypeScript source, for example `"." : "./src/index.ts"`, and set `"sideEffects": ["**/*.css"]`. There is no build step. Do not add a CSS import to `src/index.ts`, a Tailwind plugin or a CSS-injection plugin. The components take a `style` prop for overrides, and no `className`, which is the rakoi rule. Their own styles set `paddingBlock` and `paddingInline`, so an override must use those two properties, not `padding`.
- **Check:** `grep -n 'tailwind\|libInjectCss' packages/<ui>/package.json packages/<ui>/vite.config.ts 2>/dev/null` prints nothing, and `bun run check-types --filter <ui>` exits 0.

### 7. Guard the two silent failures with tests

- **Do:** Add two tests next to the shared package:
  1. **Layers:** parse the shared stylesheet with PostCSS and assert that every global rule sits inside `@layer reset`. rakoi's [stylesheet test](https://github.com/niway-dev/rakoi-monorepo/blob/main/packages/web-ui/src/__tests__/stylesheet.test.ts) does this.
  2. **Include globs:** build each app's StyleX CSS with that app's own PostCSS config. Assert that every `var(--x…)` used is defined, and that the CSS contains a known variable from each shared component. rakoi's [stylex-css test](https://github.com/niway-dev/rakoi-monorepo/blob/main/packages/web-ui/src/__tests__/stylex-css.test.ts) does this.
- **Check:** Both tests pass. Remove the shared folder from one `include` glob: the include test exits 1. Restore the glob: it exits 0. (The failure is the expected result from the sources. This run was not done.)

### 8. Preload the compiler for `bun test` (only when tests run under Bun)

- **Do:** `bun test` does not run Vite, so it needs a preload that compiles the workspace sources with the same StyleX options, and caches the output on disk. admin-kit does this: [bun-preload.ts](https://github.com/niway-dev/admin-kit/blob/main/packages/admin-kit/build/bun-preload.ts) registers a `Bun.plugin` that compiles StyleX in workspace sources, and [stylex-plugin.ts](https://github.com/niway-dev/admin-kit/blob/main/packages/admin-kit/build/stylex-plugin.ts) holds the shared compile function. Register the preload in `bunfig.toml`:
  ```toml
  [test]
  preload = ["./packages/<ui>/build/bun-preload.ts"]
  ```
  The cache key must include the compiler versions, the options, the relative path, the module's source, and the contents of every `*.stylex.*` file in the repository, because StyleX reads those files at compile time.
- **Check:** `bun test <a test that renders a StyleX component>` exits 0. Without the preload, the same test fails. The sources say `stylex.create` throws without the compiler, and this run was not done. A second run writes no new files to the cache folder.

## New output

The app has StyleX next to its existing styles, with one shared package and two guard tests. The build output changes only by the StyleX stylesheet.

| Measure                                 | Before | After |
| --------------------------------------- | ------ | ----- |
| CSS per page, raw and gzip              |        |       |
| JavaScript per page, raw and gzip       |        |       |
| Screens with pixel differences (wiring) |        |       |
| Tests passed / skipped, per suite       |        |       |

Done when:

- The build, the type check and the tests exit 0, with the same counts as the baseline plus the two guard tests.
- Removing one `include` glob fails the include test.
- The wiring-only pull request shows no pixel differences on the public pages.
- `bun install --frozen-lockfile` exits 0.

## Stays out

- **Screens that still use another styling system.** Moving them is the [Tailwind to StyleX recipe](../tailwind-to-stylex/).
- **Suites that need Vitest.** Drizzle schema snapshots with a `new Date()` default fail under `bun test`: Bun prints `() => new Date()` as `() => new Date`. In admin-kit this was 14 failing snapshots, and the bun test pull request linked above records them. Those suites stay on Vitest until the upstream fix lands.
- **Desktop CSS Modules.** Kaipu has 91 of them and migrates them one at a time, not in this change.
- **Build time.** No source measured the wiring's effect on build time, so this recipe gives no number for it.

## Applied in

| Repository     | Pull request                                                                                                                                                                                                                                               | Result                                                                                                                                                                                                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| rakoi-monorepo | [compile StyleX next to Tailwind](https://github.com/niway-dev/rakoi-monorepo/pull/93), [StyleX components in the shared package](https://github.com/niway-dev/rakoi-monorepo/pull/94), [Marea theme](https://github.com/niway-dev/rakoi-monorepo/pull/96) | Steps 1 to 4, 6 and 7. The wiring PR changed 15 files (+941, −88) and showed 0 differing pixels on three public pages at 1280 and 390 px, light and dark. The components PR changed 89 files. About 40 KB of StyleX CSS on every page before any screen used it. |
| kaipu-record   | [StyleX stages 0 and 1](https://github.com/niway-dev/kaipu-record/pull/212), [the shared package stops shipping a second Tailwind build](https://github.com/niway-dev/kaipu-record/pull/214)                                                               | Steps 2, 3, 5 and 6. Kaipu pinned `dev: false` in both configs. Removing the duplicate Tailwind build took the landing's render-blocking CSS from about 160 KB to about 116 KB (its own measurement, one run).                                                   |
| admin-kit      | [bun test with a cached StyleX preload](https://github.com/niway-dev/admin-kit/pull/107)                                                                                                                                                                   | Step 8 only. `bun run test:bun` gave 996 passed, 1 skipped and 14 failed (the Drizzle date snapshots above), in 17.0 s on Bun 1.5.0. The panel itself is not this recipe: it ships built CSS (see Does not apply).                                               |

Status stays Draft: the sources followed the wiring, but no repository followed every step of this recipe as written, and the `defineVars` form in step 5 is not in any source.

## Changelog

- 2027-01-01: First version, distilled from the rakoi-monorepo, kaipu-record and admin-kit pull requests above.
