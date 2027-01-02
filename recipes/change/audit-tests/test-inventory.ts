// Usage: bun test-inventory.ts [repo-dir]
// Lists the test files that git tracks in a repository and guesses each file's kind from its
// path and imports: type (type assertions), e2e (Playwright, an e2e folder, or *.e2e.*),
// integration (an integration folder or *.integration.*), and unit (everything else).
// The guess is rough. Read the file list before deleting anything on the strength of a count.
import { $ } from "bun";
import { resolve } from "node:path";

type Kind = "e2e" | "integration" | "unit" | "type";
const KINDS: Kind[] = ["e2e", "integration", "unit", "type"];

const dir = resolve(Bun.argv[2] ?? ".");
const listing = await $`git -C ${dir} ls-files`.text();
const files = listing
  .split("\n")
  .filter(
    (f) =>
      /\.(test|spec|e2e|integration)\.[cm]?[jt]sx?$/.test(f) ||
      /(^|\/)__tests__\/.+\.[cm]?[jt]sx?$/.test(f),
  );

// A test call: it(, test(, and their .each, .concurrent, .skip, .only, .todo, .fails forms.
// test.step( is not a test and is not counted.
const TEST_CALL =
  /^\s*(?:it|test)(?:\.(?:each|concurrent|skip|only|todo|fails))*\s*\(/gm;

function classify(file: string, text: string): Kind {
  if (/\b(expectTypeOf|assertType)\b|from ["']tsd["']/.test(text))
    return "type";
  if (
    /(^|\/)(e2e|playwright)\//.test(file) ||
    /\.e2e\./.test(file) ||
    /from ["']@playwright\/test["']/.test(text)
  ) {
    return "e2e";
  }
  if (/(^|\/)integration\//.test(file) || /\.integration\./.test(file)) {
    return "integration";
  }
  return "unit";
}

type Row = { files: number; tests: number; mocks: number; timers: number };
const totals = new Map<Kind, Row>(
  KINDS.map((k) => [k, { files: 0, tests: 0, mocks: 0, timers: 0 }]),
);
const perFile: { file: string; kind: Kind; tests: number }[] = [];

for (const file of files) {
  const text = await Bun.file(resolve(dir, file)).text();
  const kind = classify(file, text);
  const tests = [...text.matchAll(TEST_CALL)].length;
  const mocks = [...text.matchAll(/\b(?:vi|jest)\.mock\(/g)].length;
  const timers = [...text.matchAll(/\b(?:setTimeout|sleep)\s*\(/g)].length;
  const row = totals.get(kind)!;
  row.files += 1;
  row.tests += tests;
  row.mocks += mocks;
  row.timers += timers;
  perFile.push({ file, kind, tests });
}

const pad = (value: string | number, width: number) =>
  String(value).padStart(width);

console.log(`test files tracked by git: ${files.length}`);
console.log("");
console.log(
  `${"kind".padEnd(12)}${pad("files", 7)}${pad("tests", 8)}${pad("mocks", 8)}${pad("timers", 8)}`,
);
for (const kind of KINDS) {
  const row = totals.get(kind)!;
  console.log(
    `${kind.padEnd(12)}${pad(row.files, 7)}${pad(row.tests, 8)}${pad(row.mocks, 8)}${pad(row.timers, 8)}`,
  );
}
console.log("");
console.log("ten files with the most test calls:");
for (const entry of perFile.sort((a, b) => b.tests - a.tests).slice(0, 10)) {
  console.log(`${pad(entry.tests, 6)}  ${entry.kind.padEnd(12)}${entry.file}`);
}
