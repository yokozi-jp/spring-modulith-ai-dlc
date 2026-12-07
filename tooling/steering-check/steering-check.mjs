// steering-check.mjs: .kiro/steering の docs/ への参照の実在、#[[file:docs/...]] での展開、frontmatter の inclusion と必須の項目を検査する（ADR-038）。
// 使い方: node tooling/steering-check/steering-check.mjs [リポジトリのルート]（既定は .）。task okf-check の docs-boundary-check が呼ぶ。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? ".";
// パスの文字は、ASCII の英数字と _./- と、記号でも空白でもない非 ASCII の文字である。
// ASCII だけにすると docs/日本語の文書.md が docs/ で切れ、実在する docs/ として通る。
// ponytail: steering は常に .kiro/steering/ 直下にあるため、先頭の ../ を落としてリポジトリルート相対として解決する。
const docsPath = /(?<![\w./-])(?:\.\.\/)*(docs\/(?:[\w./-]|[^\p{ASCII}\p{P}\p{S}\s])*)/gu;
const allowed = new Set(["always", "fileMatch", "manual", "auto"]);
const missing = new Set();
const expanded = [];
const errors = [];
for (const file of readdirSync(join(root, ".kiro/steering")).filter((name) => name.endsWith(".md")).sort()) {
  const path = `.kiro/steering/${file}`;
  const text = readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");
  for (const [, target] of text.matchAll(docsPath)) {
    const docs = target.replace(/\.+$/, "");
    if (!existsSync(join(root, docs))) missing.add(`${path}: ${docs}`);
  }
  const lines = text.split("\n");
  lines.forEach((line, index) => {
    if (line.includes("#[[file:docs/")) expanded.push(`${path}:${index + 1}: ${line.trim()}`);
  });
  if (lines[0] !== "---") continue;
  const end = lines.indexOf("---", 1);
  if (end < 0) {
    errors.push(`${path}: frontmatter の終端 --- がありません`);
    continue;
  }
  const frontmatter = lines.slice(1, end);
  const entry = (name) => {
    const index = frontmatter.findIndex((candidate) => candidate.startsWith(`${name}:`));
    return index < 0 ? undefined : {
      index,
      raw: frontmatter[index].slice(frontmatter[index].indexOf(":") + 1).trim(),
    };
  };
  const scalar = (item) => item?.raw.replace(/^(['"])(.*)\1$/, "$2");
  const quotedString = (raw) => /^(['"]).+\1$/.test(raw ?? "");
  const plainString = (raw) => Boolean(raw)
    && !/^[#\[{>|!&*]/.test(raw)
    && !/\s+#/.test(raw)
    && !/^(null|~|true|false|[-+]?\d+(\.\d+)?)$/i.test(raw);
  const stringValue = (raw) => quotedString(raw) || plainString(raw);
  const inclusionItem = entry("inclusion");
  const inclusion = scalar(inclusionItem) ?? "always";
  if ((inclusionItem && !stringValue(inclusionItem.raw)) || !allowed.has(inclusion)) {
    errors.push(`${path}: inclusion が不正です: ${inclusion || "(empty)"}`);
    continue;
  }
  const required = inclusion === "fileMatch"
    ? ["fileMatchPattern", "name", "description"]
    : inclusion === "auto" ? ["name", "description"] : [];
  for (const name of required) {
    const item = entry(name);
    const rest = item ? frontmatter.slice(item.index + 1) : [];
    const nextKey = rest.findIndex((line) => /^[A-Za-z][A-Za-z0-9_-]*:/.test(line));
    const nested = nextKey < 0 ? rest : rest.slice(0, nextKey);
    const blockValues = nested
      .filter((line) => /^\s+-\s+\S/.test(line))
      .map((line) => line.replace(/^\s+-\s+/, "").trim());
    const inlineList = /^\[.*\]$/.test(item?.raw ?? "")
      && item.raw.slice(1, -1).trim().length > 0;
    const valid = name === "fileMatchPattern"
      ? stringValue(item?.raw)
        || inlineList
        || (blockValues.length > 0 && blockValues.every(stringValue))
      : stringValue(item?.raw);
    if (!valid) errors.push(`${path}: ${inclusion} には文字列の ${name} が必要です`);
  }
}
if (missing.size > 0) {
  console.error(`✗ steering が存在しない docs/ のパスを指しています。パスの直後に日本語を続けると、日本語までをパスとして読みます。パスをバッククォートで囲むか、パスの後に空白を置いてください。\n${[...missing].map((entry) => `    - ${entry}`).join("\n")}`);
  process.exitCode = 1;
}
if (expanded.length > 0) {
  console.error(`✗ steering が #[[file:docs/...]] で docs を展開しています。パスを文字列で書いてください。\n${expanded.map((entry) => `    - ${entry}`).join("\n")}`);
  process.exitCode = 1;
}
if (errors.length > 0) {
  console.error(`✗ steering の frontmatter が不正です。\n${errors.map((error) => `    - ${error}`).join("\n")}`);
  process.exitCode = 1;
}
if (process.exitCode === undefined) console.log("steering-check OK: steering の docs/ への参照と frontmatter に誤りはない");
