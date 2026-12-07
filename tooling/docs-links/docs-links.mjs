// docs-links.mjs: docs の Markdown のリンクと参照の定義のうち、相対パスの宛先が実在するかと、.kiro/ を指していないか（ADR-038）を検査する。
// 使い方: node tooling/docs-links/docs-links.mjs [docs のディレクトリ]（既定は docs）。task okf-check と static-analysis.yml が呼ぶ。
// フェンスのコードブロックとインラインコードの中は、リンクとして描かれないので見ない。宛先の # 以降（見出し）は見ない。
// ponytail: 字下げ（4 文字）のコードブロックは地の文として読む。リストの続きの段落と見分けるには、リストの構造を読む必要がある。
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
const steering = [];
for (const file of files) {
  // 開いているフェンス（``` や ~~~~ など）。CommonMark と同じく、同じ文字で同じ長さ以上の、info string のない行だけが閉じる。
  let fence;
  readFileSync(file, "utf8").split(/\r?\n/).forEach((line, index) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker?.[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
      return;
    }
    if (marker) {
      fence = marker[1];
      return;
    }
    const text = line.replace(/`[^`]*`/g, "");
    const targets = [...text.matchAll(inlineLink)].map((match) => match[1]);
    const defined = definition.exec(text)?.[1];
    if (defined) targets.push(defined);
    // URL で .kiro/ を指しても、docs が steering に依存する。
    steering.push(...targets.filter((target) => target.includes(".kiro/")).map((target) => `${file}:${index + 1} -> ${target}`));
    for (const target of targets.filter((candidate) => !external.test(candidate))) {
      checked++;
      if (!existsSync(join(dirname(file), target.replace(/[#?].*$/, "")))) missing.push(`${file}:${index + 1} -> ${target}`);
    }
  });
}

if (steering.length > 0) {
  console.error("✗ docs/ から .kiro/ 配下へリンクしています。依存は steering → docs の一方向にしてください。");
  console.error(steering.map((entry) => `    - ${entry}`).join("\n"));
}
if (missing.length > 0) {
  console.error(`✗ docs/ のリンクの宛先が ${missing.length} 件存在しません。リンクを書いた文書からの相対パスを直してください。`);
  console.error(missing.map((entry) => `    - ${entry}`).join("\n"));
}
if (steering.length > 0 || missing.length > 0) process.exit(1);
console.log(`docs-links OK: 相対パスのリンク ${checked} 件の宛先が存在する`);
