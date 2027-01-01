# Move an app from Tailwind to StyleX, screen by screen

> Status: Draft, distilled from public pull requests | Last verified: 2027-01-01 (from the sources; the steps were not run) | Versions in the sources: Tailwind 4 with `@tailwindcss/vite`, StyleX 0.19.2, Vite 7.3.8, Bun 1.3.4

This recipe replaces Tailwind with StyleX one screen at a time. Each pull request compares its screens with the baseline, the app runs both systems until the last screen moves, and the last step removes Tailwind and checks that no Tailwind class is left.

## Problem

Tailwind and StyleX styles land on the same page and share one cascade. A rewrite of the whole app in one pull request is too large to review, and it cannot show which screen changed. Moving screens one at a time means both systems run together, and the order of their stylesheets, duplicate CSS variables, duplicate libraries and the global reset decide how a screen looks. These conflicts fail silently: the page renders, and a margin or a popup sits in the wrong place.

Signals that a repository has it:

- Tailwind is in the app: `grep -rln '@tailwindcss/vite' --include=package.json --include=vite.config.ts apps packages` lists the app.
- Screens still use Tailwind classes. Count the source files that contain them:
  ```sh
  grep -rlE --include='*.tsx' --include='*.ts' --exclude-dir=node_modules 'className="[^"]*(^|[ "])(flex|grid|hidden|(sm|md|lg|xl|2xl):[a-z-]+|p[xytblr]?-[0-9]+|m[xytblr]?-[0-9]+|text-(xs|sm|base|lg|xl)|bg-[a-z]+|rounded(-[a-z]+)?|gap-[0-9]+)' apps packages | wc -l
  ```
  A number above 0 means Tailwind is still in use.

## Applies when

- The app uses Tailwind 4 through `@tailwindcss/vite` on a Vite build, as the sources do. Tailwind 3 was not in any source.
- Each screen is a route, so it can move without the others.

## Does not apply when

- The app is small enough to review in one pull request. No source tested that case, so this recipe gives no evidence for it. A small app can probably merge steps 1 to 6 into fewer pull requests, but that is untested.
- The change is only adding StyleX to an app that has no Tailwind. Use the [add StyleX recipe](../add-stylex/) instead.

## Analysis

- **Rejected: one rewrite pull request.** rakoi's final pull request alone had to explain 53 differing captures out of 170. Moving one screen group per pull request splits that review, and each difference goes to the screen it belongs to.
- **Rejected: keeping both systems.** Tailwind and its shadcn components kept a second colour palette alive, and new code picked it up. Kaipu found that half of what still used Tailwind was dead code, which the removal showed (see the Kaipu removal pull request in Applied in).
- **Rejected: keeping Tailwind's reset.** Tailwind's Preflight sets margins, list styles, box sizing and button fonts. Removing it moves spacing. rakoi copied those base styles into its reset layer so spacing stays the same. Kaipu wrote a small app-owned base and checked it: a computed-style comparison of every element on 5 pages, at 2 widths, in 2 themes, found one difference, a `font-family` string, and the text rendered the same.
- **Trap: Tailwind and StyleX share one cascade.** Tailwind v4 puts its utilities in `@layer utilities`, and StyleX writes its rules after them. Declare the layer order first in both stylesheets, and keep `@stylex;` out of the file Tailwind parses. rakoi keeps the StyleX stylesheet in its own file, and a test checks the first statement of each file. The effect is that a Tailwind class cannot override a StyleX property.
- **Trap: a stylesheet loaded twice.** rakoi's shell pull request found the legacy stylesheet loaded twice. `md:static` lost to `fixed`, so the "Save expense" bar floated over the member list. Kaipu found the same mechanism in a package that shipped its own Tailwind build: about 52 KB of duplicate CSS, and a responsive class lost to the later copy of a base utility. Tailwind v4 emits `.flex` in one stylesheet and `.md\:hidden` in another, and the later `.flex` wins over the responsive rule, so a layout that works in development breaks in the production build. Keep exactly one Tailwind build per app, and check it (step 1).
- **Trap: an unlayered rule beats every layered style.** While both systems run, a new global rule must sit in `@layer reset`. A rule outside any layer overrides StyleX and Tailwind both.
- **Trap: two themes define the same variable names.** rakoi's new theme and old theme both defined `--font-sans` and `--radius-*`. The old theme wrote them into its Tailwind classes, so the names came out wrong. Give each variable one owner, and rename one theme's variables.
- **Trap: new page rules reach old screens.** rakoi gated its new page rules behind a `data-ui="v2"` attribute on the page, so they applied only to migrated screens. It removed the gate at the end, when every screen had moved.
- **Trap: two copies of one library.** rakoi's shared package shipped its own copy of the toast library. The production error messages went to a container that was not on the screen, so failed requests showed no message. Ship one copy, and keep both toast containers mounted only until the last Tailwind screen moves (rakoi mounted both that way). A hand-edited lockfile caused a similar duplicate in rakoi: Bun 1.3.4 installed a second copy of the data-fetching library until the entry was fixed. Check the frozen install (step 6).
- **Trap: new class names collide with old ones.** rakoi's new Markdown classes had to be renamed, because the old names existed in the legacy stylesheet.
- **Trap: end-to-end tests that pick rows by position.** The API returns members in no fixed order, and an e2e test that filled split rows by position broke. Pick rows by name.

## Solution

Each numbered step is one or more pull requests. Step 0 goes in the first one's description.

### 0. Record the baseline

- **Do:** On the default branch, record:
  - the number of source files with Tailwind classes, using the count command under Problem;
  - the production build's CSS and JavaScript sizes, raw and gzipped, as in the [add StyleX recipe's step 0](../add-stylex/#0-record-the-baseline);
  - screenshots of the public pages and one signed-in screen, at 1280 and 390 px, light and dark, from the production build with stubbed API responses;
  - the test counts per suite.
- **Check:** `bun run build --filter <app>` exits 0, and the numbers and screenshots are in the first pull request under "Before".

### 1. Compile StyleX next to Tailwind, with one layer order

- **Do:** Apply steps 1 to 4 of the [add StyleX recipe](../add-stylex/) and keep Tailwind. Put the same layer order line at the top of both the file Tailwind reads and the StyleX file. The rakoi line is `@layer properties, theme, reset, base, components, utilities;`. Keep `@stylex;` in its own file, and link that file after Tailwind's stylesheet in the root route. Build Tailwind's output once per app, and do not import a Tailwind stylesheet from a shared package.
- **Check:** A test reads the first statement of each stylesheet and expects the same layer order (rakoi's [layer order test](https://github.com/niway-dev/rakoi-monorepo/blob/main/apps/rakoi-web/src/__tests__/css-layer-order.test.ts) does this). Then `grep -rlF '.flex{' apps/<app>/dist --include='*.css' | wc -l` prints 1, which means the base utilities sit in one stylesheet only. If it prints 2 or more, the build ships the duplicate from Analysis, and the step is not done. Public pages show 0 differing pixels against the baseline.

### 2. Gate new global rules to migrated pages

- **Do:** Put new page rules (background, font, focus ring) in `@layer reset`, and make them apply only under an attribute that migrated screens carry, such as `data-ui="v2"`. Set the attribute on each migrated screen only.
- **Check:** `grep -rn 'data-ui=' apps/<app>/src` lists only migrated screens, and the baseline screens show 0 differing pixels.

### 3. Put the new components behind their own entry

- **Do:** Move the old components to a `legacy` folder in one commit that changes no CSS. Export the new StyleX components from a separate entry (rakoi uses `<ui>/v2`), so old imports stay the same. Give new global class names their own prefix.
- **Check:** The built CSS is byte-identical before and after the move: `cmp` of the two files prints nothing. Screens still import the old entry: `grep -rln "<ui>/v2" apps/<app>/src` lists only migrated screens.

### 4. Move one screen group per pull request

- **Do:** Move the components and classes of one screen group, and keep routes, copy, analytics events and test ids. The rakoi order was: the public and auth screens, then the signed-in shell, then the group screen, settle-up, people and settings, the expense sheet, the wallet and the inbox (each is a pull request in Applied in). Keep the legacy toaster and the new one mounted until the last Tailwind screen has moved.
- **Check:** In each pull request, `grep -n 'className=' <moved files>` prints nothing. Screenshots differ from the baseline only where the pull request says they should, and each difference has a reason in its description. Every test passes with the same counts, plus any new ones.

### 5. Replace Tailwind's reset before removing Tailwind

- **Do:** Copy the base styles that Tailwind's Preflight sets into the app's reset layer. rakoi put them in its [reset stylesheet](https://github.com/niway-dev/rakoi-monorepo/blob/main/packages/web-ui/src/lib/reset.css), so spacing does not move. Kaipu wrote its own base layer instead.
- **Check:** Write a script that reads `getComputedStyle` for every element on 5 pages, at 2 widths, in 2 themes, before and after the change, and diff the two files. The diff must show only the differences the pull request names. Kaipu's diff showed one, the `font-family` string, and no visible change.

### 6. Remove Tailwind

- **Do:**
  1. Remove `tailwindcss`, `@tailwindcss/vite` and the helpers that only Tailwind used (Kaipu removed `tailwind-merge`, `clsx`, `class-variance-authority`, `tw-animate-css`, `shadcn` and `next-themes`) from every `package.json`. Remove the Tailwind plugin from the Vite config.
  2. Delete the legacy components, and any component that nothing imports. rakoi deleted a confirm dialog this way.
  3. Make the layer order line name only the layers you still use. rakoi's final `index.css` starts with `@layer reset;`.
  4. Remove the old toaster.
  5. Leave `components.json` if the shadcn CLI still needs it. rakoi keeps its Tailwind block because the CLI rejects the file without it, and nothing uses Tailwind.
- **Check:** `bun install --frozen-lockfile` exits 0. The residue check in step 7 prints nothing. The built CSS has no Tailwind output: `grep -rl -e '--tw-' -e '@layer utilities' apps/<app>/dist --include=*.css` prints nothing.

### 7. Check that no Tailwind class remains

- **Do:** Run two commands.
  1. Class names in source files:
     ```sh
     grep -rnE --include='*.tsx' --include='*.ts' --exclude-dir=node_modules --exclude-dir=.claude 'className="[^"]*(^|[ "])(flex|grid|hidden|container|truncate|sr-only|italic|uppercase|underline|absolute|relative|fixed|sticky|items-[a-z]+|justify-[a-z]+|shrink-[0-9]|grow|overflow-(hidden|auto)|z-[0-9]+|w-[0-9]+|h-[0-9]+|size-[0-9]+|space-[xy]-[0-9]+|font-(bold|semibold|medium)|(sm|md|lg|xl|2xl):[a-z-]+|p[xytblr]?-[0-9]+|m[xytblr]?-[0-9]+|text-(xs|sm|base|lg|xl)|bg-[a-z]+|rounded(-[a-z]+)?|gap-[0-9]+)([ "]|$)' apps packages
     ```
  2. Tailwind imports and config in source, CSS and `package.json`:
     ```sh
     grep -rn -i 'tailwind' --include='*.ts' --include='*.tsx' --include='*.cjs' --include='*.css' --include='package.json' --exclude-dir=node_modules apps packages
     ```
- **Check:** Both print nothing, except one expected line when step 5 copied Tailwind's reset: the license attribution at the top of that reset file names Tailwind. Keep the attribution, and say in the pull request that the one line is the attribution. This is a pattern match, so a clean result does not prove that no Tailwind class remains: a class built from a variable, such as `cn(...)` with a Tailwind string inside, does not match. The pattern does find real classes: on the rakoi-monorepo tree after its Tailwind removal it matched 0 lines, and on the commit before that removal it matched 24 lines in `apps` and `packages`.

### 8. Update the docs

- **Do:** Replace the Tailwind commands and design notes in the docs, `CLAUDE.md` or `AGENTS.md`, and the contributor guide. Leave history (an accepted decision record) as it is.
- **Check:** `grep -rli 'tailwind' --include='*.md' --include='*.mdx' . --exclude-dir=node_modules` lists only history files.

## New output

The app has no Tailwind. Every screen is StyleX, and the one stylesheet holds the reset and the StyleX rules. Fill in the table in the pull request:

| Measure                            | Before | After |
| ---------------------------------- | ------ | ----- |
| Source files with Tailwind classes |        | 0     |
| CSS per page, raw and gzip         |        |       |
| JavaScript per page, raw and gzip  |        |       |
| Fonts                              |        |       |
| Screens with pixel differences     |        |       |
| Tests passed / skipped, per suite  |        |       |

Done when:

- The residue checks in step 7 print nothing, and the built CSS has no Tailwind output.
- Every screen differs from the baseline only where its pull request names a reason.
- A frozen install exits 0, and the lockfile has one copy of each shared library.

## Stays out

- **Mobile and native apps.** They use another styling system and are not part of this change.
- **API and server packages.** They have no styles.
- **Desktop CSS Modules.** Kaipu has 91 of them and moves them one at a time. They are not part of a Tailwind removal.
- **Copy, layout and analytics.** A migration pull request must not change them. rakoi's public-screen pull request kept layout, copy, redirects and analytics events as they were.

## Applied in

| Repository     | Pull request                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Result                                                                                                                                                                                                                                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| rakoi-monorepo | [compile StyleX next to Tailwind](https://github.com/niway-dev/rakoi-monorepo/pull/93), [components behind a v2 entry](https://github.com/niway-dev/rakoi-monorepo/pull/94), [public and auth screens](https://github.com/niway-dev/rakoi-monorepo/pull/100), [signed-in shell](https://github.com/niway-dev/rakoi-monorepo/pull/103), [group screen](https://github.com/niway-dev/rakoi-monorepo/pull/106), [settle-up](https://github.com/niway-dev/rakoi-monorepo/pull/110), [people and settings](https://github.com/niway-dev/rakoi-monorepo/pull/112), [expense sheet](https://github.com/niway-dev/rakoi-monorepo/pull/116), [Add sheet](https://github.com/niway-dev/rakoi-monorepo/pull/117), [wallet month view](https://github.com/niway-dev/rakoi-monorepo/pull/118), [wallet recurring tab](https://github.com/niway-dev/rakoi-monorepo/pull/119), [inbox as home](https://github.com/niway-dev/rakoi-monorepo/pull/121), [remove Tailwind and the old components](https://github.com/niway-dev/rakoi-monorepo/pull/130) | Steps 1 to 8. The final pull request: CSS 151 to 68 kB raw (31.8 to 17.5 kB gzipped); JavaScript 1,440 to 1,267 kB (473 to 419 kB gzipped); fonts 435 to 168 kB. 170 captures compared, 117 identical, 53 different, each difference listed in the pull request.                                                                                                              |
| kaipu-record   | [StyleX stages 0 and 1](https://github.com/niway-dev/kaipu-record/pull/212), [the shared package stops shipping a second Tailwind build](https://github.com/niway-dev/kaipu-record/pull/214), [remove Tailwind, shadcn and the shared web-ui from the web app](https://github.com/niway-dev/kaipu-record/pull/734)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Steps 1, 5 and 6, with the screens moved earlier and Tailwind removed in one pull request (43 files, +961 and −449). Pixel differences stayed under about 2,700 px per page, and the light legal page showed 0. The production CSS has no Tailwind output. The duplicate Tailwind build removed 52 KB of CSS (landing render-blocking CSS from about 160 KB to about 116 KB). |

The sizes come from the pull request descriptions, each one run by its author. The sources do not record build times, so this recipe has no number for them.

Status stays Draft. The Kaipu removal was one pull request after earlier stages, not the incremental path this recipe describes. No source ran every step in order.

## Changelog

- 2027-01-01: First version, distilled from the rakoi-monorepo and kaipu-record pull requests above.
