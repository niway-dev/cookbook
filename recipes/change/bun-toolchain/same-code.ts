// Usage: bun same-code.ts <base> <head>
// Exits 0 when every changed JS/TS file compiles to the same code in both commits.
import { $ } from "bun";

const [base, head] = Bun.argv.slice(2);
if (!base || !head) {
  console.error("usage: bun same-code.ts <base> <head>");
  process.exit(2);
}

const names =
  await $`git diff --name-only --diff-filter=M ${base} ${head}`.text();
const files = names.split("\n").filter((f) => /\.(c|m)?[jt]sx?$/.test(f));

let changed = 0;
for (const file of files) {
  const loader = /x$/.test(file) ? "tsx" : "ts";
  const t = new Bun.Transpiler({ loader, minifyWhitespace: true });
  const before = t.transformSync(await $`git show ${base}:${file}`.text());
  const after = t.transformSync(await $`git show ${head}:${file}`.text());
  if (before !== after) {
    console.log(`code changed: ${file}`);
    changed++;
  }
}

console.log(
  `${files.length - changed} of ${files.length} files compile to the same code`,
);
process.exit(changed ? 1 : 0);
