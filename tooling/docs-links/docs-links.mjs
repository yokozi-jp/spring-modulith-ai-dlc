// docs-links.mjs: docs の Markdown のリンクと参照の定義のうち、相対パスの宛先が実在するかと、.kiro/ を指していないか（ADR-038）を検査する。
// あわせて、このテンプレートの Issue、PR、commit などを指す URL と、地の文の #番号が docs にないか（ADR-159）を検査する。
// 使い方: node tooling/docs-links/docs-links.mjs [docs のディレクトリ]（既定は docs）。task okf-check と static-analysis.yml が呼ぶ。
// フェンスのコードブロックとインラインコードの中は、リンクとして描かれないので見ない。宛先の # 以降（見出し）は見ない。
// テンプレートの識別子は定数で持つ。派生のリポジトリでも、元のテンプレートを指す URL を同じ形で止めるためである。
// 既存の違反は、self-reference-baseline.txt（環境変数 DOCS_LINKS_BASELINE で替えられる）にファイルと行数で載せる。行数が一覧と違えば、増えても減っても失敗にする。
// ponytail: リポジトリを移したときは、新しい識別子を templateRepos に足し、旧い識別子も残す（旧い URL が docs に戻らないようにする）。
// ponytail: 字下げ（4 文字）のコードブロックは地の文として読む。リストの続きの段落と見分けるには、リストの構造を読む必要がある。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const docs = process.argv[2] ?? "docs";
const inlineLink = /\]\(([^)\s]+)[^)]*\)/g;
const definition = /^ {0,3}\[(?!\^)[^\]]+\]:\s+(\S+)/;
const external = /^([a-z][a-z0-9+.-]*:|#)/i;

const templateRepos = ["yokozi-jp/spring-modulith-ai-dlc"];
const repoPattern = templateRepos.join("|").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// テンプレートの URL（github.com と raw.githubusercontent.com）の、リポジトリ名より後に続く path。リポジトリの最上位だけを指す URL は通す。
const templateUrl = new RegExp(`https?://(?:www\\.|raw\\.)?(?:github|githubusercontent)\\.com/(?:${repoPattern})/\\S`, "i");
// owner/repo#123 と PR#123 は、リンクにしていなくても、番号で出典を示している。地の文の #123 は、リンクの表示名と宛先を除いてから探す。
const templateNumber = new RegExp(`(?:${repoPattern})#\\d+|\\b(?:PR|Issue)#\\d+\\b|(?<![\\w&/#])#\\d{2,}\\b`, "i");
const markdownLink = /\[[^\]]*\]\([^)]*\)/g;
const baselinePath = process.env.DOCS_LINKS_BASELINE ?? join(dirname(fileURLToPath(import.meta.url)), "self-reference-baseline.txt");
// 1 行は「ファイル<TAB>違反の行数」。数が増えても減っても失敗にし、減らした人が一覧を直す。
const baseline = new Map(
  readFileSync(baselinePath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.split("\t"))
    .map(([file, count]) => [file, Number(count)]),
);

const files = readdirSync(docs, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
  .map((entry) => join(entry.parentPath, entry.name))
  .sort();

let checked = 0;
const missing = [];
const steering = [];
const selfReferences = new Map();
const baselineKey = (file) => relative(docs, file).split("\\").join("/");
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
    // リンクの表示名と宛先は番号の参照ではない（ほかのリポジトリの [#123](…) や ](#123-見出し)）。このテンプレートへのリンクは templateUrl が見る。
    if (templateUrl.test(text) || templateNumber.test(text.replace(markdownLink, ""))) {
      const key = baselineKey(file);
      selfReferences.set(key, [...(selfReferences.get(key) ?? []), index + 1]);
    }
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

const changed = [...selfReferences].filter(([key, lines]) => lines.length !== (baseline.get(key) ?? 0));
const fixed = [...baseline].filter(([key]) => !selfReferences.has(key));
if (changed.length > 0 || fixed.length > 0) {
  console.error(`✗ docs/ が、このテンプレート（${templateRepos.join("、")}）の Issue、PR、commit などを、URL か #番号で指しています。`);
  console.error("  このテンプレートから作ったリポジトリの docs では、これらが指す先がなくなります。");
  console.error("  リンクと番号を消し、読み手に必要な事実と結論を本文に書いてください（docs/knowledge/documentation-authoring.md の「出典の書き方」）。");
  console.error(`  ${baselinePath} には、既存の違反のファイルと行数を載せています。行数が増えたら、本文を直します。減らしたら、一覧の行数を直します。`);
  for (const [key, lines] of changed) console.error(`    - ${docs}/${key}: 一覧 ${baseline.get(key) ?? 0} 行、実際 ${lines.length} 行（${lines.join(",")}）`);
  for (const [key, count] of fixed) console.error(`    - ${docs}/${key}: 一覧 ${count} 行、実際 0 行（一覧から外す）`);
}
if (steering.length > 0 || missing.length > 0 || changed.length > 0 || fixed.length > 0) process.exit(1);
console.log(`docs-links OK: 相対パスのリンク ${checked} 件の宛先が存在する。テンプレートへの参照は一覧の ${baseline.size} ファイルだけ`);
