import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadConfigFromFile } from "vite-plus";
import { describe, expect, it } from "vite-plus/test";

import { inlineDisableLimit, overusedDisables } from "./disable-reason.js";

const frontendRoot = fileURLToPath(new URL("..", import.meta.url));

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
    ["ls-files", "--cached", "--others", "--exclude-standard", "--", "*.ts", "*.tsx", "*.js"],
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

describe("行単位で lint を止めるコメントの数", () => {
  it(`1 つの規則を行単位で止めるのは、frontend 全体で ${inlineDisableLimit} 個までにする`, async () => {
    const sources = await lintedSources();

    // git が動かず 1 つも読めないと、数えずに通る。
    expect(sources.length).toBeGreaterThan(0);
    expect(overusedDisables(sources)).toStrictEqual([]);
  });

  it("上限ちょうどの規則を報告しない", () => {
    expect(overusedDisables(nodeImports(inlineDisableLimit))).toStrictEqual([]);
  });

  // 整理する前の main では、import/no-nodejs-modules を 13 個、unicorn/no-null を 8 個、行単位で止めていた。
  it("上限を超えた規則を、名前、数、override へ移す直し方とともに報告する", () => {
    const sources = [
      ...nodeImports(inlineDisableLimit),
      "/* oxlint-disable-next-line no-bitwise, import/no-nodejs-modules -- 理由。 */",
      "// eslint-disable no-bitwise -- 理由。",
    ];

    expect(overusedDisables(sources)).toStrictEqual([
      `import/no-nodejs-modules is disabled inline ${inlineDisableLimit + 1} times (limit ${inlineDisableLimit}). Move this into a scoped override in vite.config.ts.`,
    ]);
  });
});
