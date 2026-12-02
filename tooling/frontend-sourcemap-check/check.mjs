// check.mjs: 本番ビルドの配信物に source map が残らず、別の場所の source map で stack frame を元の位置へ戻せることを検査する（docs/frontend/build-and-delivery.md）。
// 使い方: node tooling/frontend-sourcemap-check/check.mjs <配信物のディレクトリ> <source map のディレクトリ> <throw する文字列>
// 失敗: 配信物に .map がある、JavaScript か CSS に sourceMappingURL がある、JavaScript に対応する source map がない、
// 文字列の位置（ブラウザが報告する 1 始まりの行と列）が、元のソースのその文字列がある行に戻らない。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { SourceMap } from "node:module";
import { join, relative } from "node:path";

const [distDir, mapDir, marker] = process.argv.slice(2);
if (!distDir || !mapDir || !marker) {
  console.error("usage: check.mjs <dist> <sourcemap-dir> <marker>");
  process.exit(2);
}

const walk = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
if (!existsSync(distDir)) {
  console.error(`配信物のディレクトリがありません: ${distDir}。先に本番ビルドを実行する。`);
  process.exit(2);
}
const files = walk(distDir);
const scripts = files.filter((file) => /\.[cm]?js$/.test(file));
const errors = [];

for (const file of files.filter((f) => f.endsWith(".map"))) {
  errors.push(`配信物に source map があります: ${file}`);
}
for (const file of files.filter((f) => /\.(?:[cm]?js|css)$/.test(f))) {
  if (readFileSync(file, "utf8").includes("sourceMappingURL=")) {
    errors.push(`配信物に sourceMappingURL があります: ${file}`);
  }
}

const mapOf = (script) => join(mapDir, `${relative(distDir, script)}.map`);
const readMap = (script) => {
  try {
    return JSON.parse(readFileSync(mapOf(script), "utf8"));
  } catch {
    errors.push(`${script} に対応する source map がありません: ${mapOf(script)}`);
    return undefined;
  }
};

// ブラウザの stack frame の行と列は 1 始まり。列は UTF-16 の単位で数え、JavaScript の文字列の添字と同じである。
let frameFound = false;
for (const script of scripts) {
  const payload = readMap(script);
  const text = readFileSync(script, "utf8");
  const index = text.indexOf(marker);
  if (payload === undefined || index < 0) continue;
  frameFound = true;
  const before = text.slice(0, index).split("\n");
  const lineno = before.length;
  const colno = before.at(-1).length + 1;
  const entry = new SourceMap(payload).findEntry(lineno - 1, colno - 1);
  if (entry.originalSource === undefined) {
    errors.push(`${script}:${lineno}:${colno} に対応する位置が source map にありません`);
    continue;
  }
  const content = payload.sourcesContent?.[payload.sources.indexOf(entry.originalSource)];
  const originalLine = content?.split("\n")[entry.originalLine] ?? "";
  if (originalLine.includes(marker)) {
    console.log(
      `OK: ${relative(distDir, script)}:${lineno}:${colno} -> ${entry.originalSource}:${entry.originalLine + 1}:${entry.originalColumn + 1}`,
    );
  } else {
    errors.push(
      `${script}:${lineno}:${colno} が元のソースへ戻りません（戻った先 ${entry.originalSource}:${entry.originalLine + 1}）`,
    );
  }
}
if (!frameFound && errors.length === 0) {
  errors.push(`配信物の JavaScript に「${marker}」がありません。ソースの文字列を変えたなら、検査の引数も変える。`);
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("frontend-sourcemap-check OK");
