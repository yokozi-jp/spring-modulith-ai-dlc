// docs-links.mjs: docs の Markdown のリンクと参照の定義のうち、相対パスの宛先が実在するかと、.kiro/ を指していないか（ADR-038）を検査する。
// あわせて、このリポジトリ自身の Issue、PR、commit などを指す URL と、地の文の #番号が docs にないか（ADR-159）を検査する。
// 使い方: node tooling/docs-links/docs-links.mjs [docs のディレクトリ]（既定は docs）。task okf-check と static-analysis.yml が呼ぶ。
// フェンスのコードブロックとインラインコードの中は、リンクとして描かれないので見ない。宛先の # 以降（見出し）は見ない。
// 自リポジトリの識別子（owner/repo）は、環境変数 DOCS_SELF_REPO、GITHUB_REPOSITORY、git の origin の順に決める。決められないときは、何も見ない検査になるので失敗にする。
// 既存の違反は、self-reference-baseline.txt（環境変数 DOCS_LINKS_BASELINE で替えられる）にファイル単位で載せ、増やせず、減らすだけにする。違反が無くなったファイルが残っていても失敗にする。
// ponytail: リポジトリを移すと識別子が変わり、旧い識別子の URL はこの検査に掛からない。移したときは、旧い識別子の URL が docs に残っていないかを grep で一度確かめる。
// ponytail: 字下げ（4 文字）のコードブロックは地の文として読む。リストの続きの段落と見分けるには、リストの構造を読む必要がある。
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const docs = process.argv[2] ?? "docs";
const inlineLink = /\]\(([^)\s]+)[^)]*\)/g;
const definition = /^ {0,3}\[(?!\^)[^\]]+\]:\s+(\S+)/;
const external = /^([a-z][a-z0-9+.-]*:|#)/i;

const originUrl = () => {
  try {
    return execFileSync("git", ["-C", docs, "remote", "get-url", "origin"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};
const selfRepo = (
  process.env.DOCS_SELF_REPO ??
  process.env.GITHUB_REPOSITORY ??
  /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/.exec(originUrl())?.[1]
)?.toLowerCase();
if (!selfRepo) {
  console.error("✗ このリポジトリの owner/repo を決められないので、自リポジトリへの参照を検査できません。DOCS_SELF_REPO に owner/repo を渡してください。");
  process.exit(1);
}
const selfPaths = ["issues", "pull", "commit", "commits", "compare", "blob", "tree"];
const selfUrl = new RegExp(`https?://github\\.com/${selfRepo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/(?:${selfPaths.join("|")})\\b`, "i");
// ](#123-見出し) のような見出しへのリンクは、番号の参照ではない。
const issueNumber = /(?<!\]\()(?<![\w&/#])#\d{2,}\b/;
const baselinePath = process.env.DOCS_LINKS_BASELINE ?? join(dirname(fileURLToPath(import.meta.url)), "self-reference-baseline.txt");
const baseline = new Set(existsSync(baselinePath) ? readFileSync(baselinePath, "utf8").split("\n").filter(Boolean) : []);

const files = readdirSync(docs, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
  .map((entry) => join(entry.parentPath, entry.name))
  .sort();

let checked = 0;
const missing = [];
const steering = [];
const selfReferences = new Map();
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
    if (selfUrl.test(text) || issueNumber.test(text)) selfReferences.set(file, [...(selfReferences.get(file) ?? []), index + 1]);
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

const baselineKey = (file) => relative(docs, file).split("\\").join("/");
const newReferences = [...selfReferences].filter(([file]) => !baseline.has(baselineKey(file)));
const staleBaseline = [...baseline].filter((key) => ![...selfReferences.keys()].some((file) => baselineKey(file) === key));
if (newReferences.length > 0) {
  console.error(`✗ docs/ が、このリポジトリ（${selfRepo}）の Issue、PR、commit を、URL（${selfPaths.join("、")}）か #番号で指しています。`);
  console.error("  このリポジトリをテンプレートにした利用者の docs では、これらが指す先がなくなります。");
  console.error("  リンクと番号を消し、読み手に必要な事実と結論を本文に書いてください（docs/adr/conventions.md の「出典の書き方」）。");
  console.error(newReferences.map(([file, lines]) => `    - ${file}:${lines.join(",")}`).join("\n"));
}
if (staleBaseline.length > 0) {
  console.error(`✗ ${baselinePath} に、自リポジトリへの参照がもう無いファイルが ${staleBaseline.length} 件残っています。一覧から外してください。`);
  console.error(staleBaseline.map((key) => `    - ${key}`).join("\n"));
}
if (steering.length > 0 || missing.length > 0 || newReferences.length > 0 || staleBaseline.length > 0) process.exit(1);
console.log(`docs-links OK: 相対パスのリンク ${checked} 件の宛先が存在する。自リポジトリへの参照は baseline の ${baseline.size} ファイルだけ`);
