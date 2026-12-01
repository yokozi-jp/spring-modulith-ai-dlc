import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { describe, expect, it } from "vite-plus/test";

const frontendRoot = fileURLToPath(new URL("..", import.meta.url));
const docsRoot = path.join(frontendRoot, "..", "docs");
const lintConfigDoc = path.join(docsRoot, "frontend", "lint-config.md");
const configSource = readFileSync(path.join(frontendRoot, "vite.config.ts"), "utf8");

const localPlugins = (
  configSource.match(/name: "[a-z-]+", specifier: "\.\/lint\/[a-z-]+\.js"/gu) ?? []
).map((declaration) => {
  const [, name = "", , specifier = ""] = declaration.split('"');
  return { name, file: path.basename(specifier, ".js") };
});

const configuredRules = new Set(
  (configSource.match(/"[a-z-]+\/[a-z-]+":/gu) ?? []).map((entry) => entry.slice(1, -2)),
);

const definedByPlugin = await Promise.all(
  localPlugins.map(async ({ name, file }) => {
    /** @type {{ default: { rules: Record<string, unknown> } }} */
    const module = await import(pathToFileURL(path.join(frontendRoot, "lint", `${file}.js`)).href);
    return Object.keys(module.default.rules).map((rule) => `${name}/${rule}`);
  }),
);
const definedRules = new Set(definedByPlugin.flat());

/**
 * @param {string} directory
 * @returns {string[]}
 */
function markdownFiles(directory) {
  /** @type {Array<{ name: string, isDirectory(): boolean }>} */
  const entries = readdirSync(directory, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return markdownFiles(entryPath);
    }
    return entry.name.endsWith(".md") ? [entryPath] : [];
  });
}

const ruleIdPattern = new RegExp(
  `(?<![\\w./-])(?:${localPlugins.map((plugin) => plugin.name).join("|")})/[a-z][a-z-]*`,
  "gu",
);
const docs = markdownFiles(docsRoot).map((file) => ({
  name: path.relative(docsRoot, file),
  text: readFileSync(file, "utf8"),
}));

describe("docs が名前で挙げる自作の lint 規則", () => {
  it("frontend/lint/ に定義があり、vite.config.ts で設定されている", () => {
    const missing = docs.flatMap(({ name, text }) =>
      (text.match(ruleIdPattern) ?? [])
        .filter((id) => !definedRules.has(id) || !configuredRules.has(id))
        .map((id) => `${name}: ${id}`),
    );

    expect(missing, "規則を改名したら、docs の規則 ID も同じ変更で直す").toStrictEqual([]);
  });

  it("lint-config.md への anchor は、見出しとして存在する", () => {
    const headings = new Set(
      (readFileSync(lintConfigDoc, "utf8").match(/^#{1,6} .+$/gmu) ?? []).map((heading) =>
        heading
          .replace(/^#+ /u, "")
          .trim()
          .toLowerCase()
          .replaceAll(/[^\p{L}\p{N}\s_-]/gu, "")
          .replaceAll(/\s/gu, "-"),
      ),
    );
    const missing = docs.flatMap(({ name, text }) =>
      (text.match(/lint-config\.md#[^)\s]+\)/gu) ?? [])
        .map((link) => decodeURIComponent(link.slice(link.indexOf("#") + 1, -1)))
        .filter((anchor) => !headings.has(anchor))
        .map((anchor) => `${name}: #${anchor}`),
    );

    expect(missing).toStrictEqual([]);
  });
});
