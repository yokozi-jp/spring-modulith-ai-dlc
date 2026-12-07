// docs-links.mjs: docs の Markdown のリンクと参照の定義のうち、相対パスの宛先が実在するかを検査する。
// 使い方: node tooling/docs-links/docs-links.mjs [docs のディレクトリ]（既定は docs）。task okf-check が呼ぶ。
// iwe は docs/ の外の宛先を、実在してもリンク切れと報告し、.sh などの .md 以外の拡張子を持つ宛先は報告しない。
// そのため okf-check の iwe の段は ../ で始まる宛先を除き、その宛先の実在はここで確かめる。
// コードブロックとインラインコードの中は、リンクとして描かれないので見ない。宛先の # 以降（見出し）は見ない。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const docs = process.argv[2] ?? "docs";
const inlineLink = /\]\(([^)\s]+)[^)]*\)/g;
const definition = /^ {0,3}\[(?!\^)[^\]]+\]:\s+(\S+)/;
const external = /^([a-z][a-z0-9+.-]*:|#)/i;

const files = readdirSync(docs, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
  .map((entry) => join(entry.parentPath, entry.name))
  .sort();

let checked = 0;
const missing = [];
for (const file of files) {
  let fenced = false;
  readFileSync(file, "utf8").split(/\r?\n/).forEach((line, index) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      return;
    }
    if (fenced) return;
    const text = line.replace(/`[^`]*`/g, "");
    const targets = [...text.matchAll(inlineLink)].map((match) => match[1]);
    const defined = definition.exec(text)?.[1];
    if (defined) targets.push(defined);
    for (const target of targets.filter((candidate) => !external.test(candidate))) {
      checked++;
      if (!existsSync(join(dirname(file), target.replace(/[#?].*$/, "")))) missing.push(`${file}:${index + 1} -> ${target}`);
    }
  });
}

if (missing.length > 0) {
  console.error(`✗ docs/ のリンクの宛先が ${missing.length} 件存在しません。リンクを書いた文書からの相対パスを直してください。`);
  console.error(missing.map((entry) => `    - ${entry}`).join("\n"));
  process.exit(1);
}
console.log(`docs-links OK: 相対パスのリンク ${checked} 件の宛先が存在する`);
