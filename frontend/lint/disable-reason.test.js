import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadConfigFromFile } from "vite-plus";
import { describe, expect, it } from "vite-plus/test";

import { inlineDisableLimit, overusedDisables } from "./disable-reason.js";

const frontendRoot = fileURLToPath(new URL("..", import.meta.url));

// Oxlint が lint する拡張子。
const lintedExtensions = [
  "js",
  "mjs",
  "cjs",
  "jsx",
  "ts",
  "mts",
  "cts",
  "tsx",
  "vue",
  "astro",
  "svelte",
];

// lint の対象と同じファイル。追跡中か ignore されていないファイルから、設定の ignorePatterns（生成物と fixture）を除く。
const lintedSources = async () => {
  const loaded = await loadConfigFromFile(
    { command: "serve", mode: "test" },
    path.join(frontendRoot, "vite.config.ts"),
  );
  /** @type {string[]} */
  const ignored = loaded?.config.lint?.ignorePatterns ?? [];
  const { stdout } = spawnSync(
    "git",
    [
      "ls-files",
      "--cached",
      "--others",
      "--exclude-standard",
      "--",
      ...lintedExtensions.map((extension) => `*.${extension}`),
    ],
    { cwd: frontendRoot, encoding: "utf8" },
  );
  return stdout
    .split("\n")
    .filter((file) => file !== "" && !ignored.some((pattern) => path.matchesGlob(file, pattern)))
    .map((file) => path.join(frontendRoot, file))
    .filter((file) => existsSync(file))
    .map((file) => readFileSync(file, "utf8"));
};

/** @param {number} count */
const nodeImports = (count) =>
  Array.from(
    { length: count },
    () =>
      '// oxlint-disable-next-line import/no-nodejs-modules -- 契約を読む。\nimport { readFileSync } from "node:fs";\n',
  );

/** @param {number} count */
const overused = (count) =>
  `no-nodejs-modules is disabled by comments ${count} times (limit ${inlineDisableLimit}). Move the ones that share a file kind and a reason into a scoped override in vite.config.ts; if none do, raise inlineDisableLimit in lint/disable-reason.js to ${count}.`;

describe("lint の規則を止めるコメントの数", () => {
  it(`1 つの規則をコメントで止めるのは、frontend 全体で ${inlineDisableLimit} 個までにする`, async () => {
    const sources = await lintedSources();

    // git が動かず 1 つも読めないと、数えずに通る。
    expect(sources.length).toBeGreaterThan(0);
    expect(overusedDisables(sources)).toStrictEqual([]);
  });

  it("上限ちょうどの規則を報告しない", () => {
    expect(overusedDisables(nodeImports(inlineDisableLimit))).toStrictEqual([]);
  });

  // 整理する前の main では、import/no-nodejs-modules を 13 個、unicorn/no-null を 8 個、typescript/explicit-function-return-type を 7 個、コメントで止めていた。
  it("上限を超えた規則を、名前、数、override へ移す直し方とともに報告する", () => {
    const sources = [
      ...nodeImports(inlineDisableLimit),
      "/* oxlint-disable-next-line no-bitwise, import/no-nodejs-modules -- 理由。 */",
      "// eslint-disable no-bitwise -- 理由。",
    ];

    expect(overusedDisables(sources)).toStrictEqual([overused(inlineDisableLimit + 1)]);
  });

  // Oxlint は、どの書き方でも同じ規則を止める。
  it.each([
    [
      "JSX の式の中のコメント",
      "<p>\n  {/* oxlint-disable-next-line import/no-nodejs-modules -- 理由。 */}\n</p>",
    ],
    ["プラグインの名前を省いた書き方", "// oxlint-disable-next-line no-nodejs-modules -- 理由。"],
    [
      "ESLint のプラグインの名前で書いた書き方",
      "// eslint-disable-next-line import-x/no-nodejs-modules -- 理由。",
    ],
    [
      "複数行のブロックコメント",
      "/*\n  oxlint-disable-next-line\n  no-bitwise,\n  import/no-nodejs-modules\n  -- 理由。\n*/",
    ],
  ])("%sも、同じ規則として数える", (_label, comment) => {
    expect(overusedDisables([...nodeImports(inlineDisableLimit), comment])).toStrictEqual([
      overused(inlineDisableLimit + 1),
    ]);
  });

  it("末尾のカンマの後の空の名前を、規則として数えない", () => {
    const sources = Array.from(
      { length: inlineDisableLimit + 1 },
      () => "// oxlint-disable-next-line import/no-nodejs-modules, -- 理由。",
    );

    expect(overusedDisables(sources)).toStrictEqual([overused(inlineDisableLimit + 1)]);
  });
});
