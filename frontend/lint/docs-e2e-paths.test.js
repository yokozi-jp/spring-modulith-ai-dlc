import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

const repositoryRoot = fileURLToPath(new URL("../..", import.meta.url));
const e2eRoot = path.join(repositoryRoot, "frontend/apps/web/e2e");

// 参照を探す場所。ADR は当時の判断の記録なので、パスを書き換えない。
const referring = [
  "docs",
  ".agents",
  ".kiro",
  "AGENTS.md",
  "README.md",
  "Taskfile.yml",
  "taskfile",
  "tooling",
];
const historical = path.join("docs", "adr") + path.sep;

// e2e/ の中のファイルを指す参照。docs/e2e/ のように前に / が付くものは、別のディレクトリなので除く。
// ../ からたどる frontend/apps/web/e2e/ と、検証スキルの drive.mjs が e2e/ からの相対パスで読む e2e("...") も参照にする。
const e2eFile =
  /(?:(?<![\w./-])(?:(?:frontend\/)?apps\/web\/)?|(?<=\.\.\/)frontend\/apps\/web\/)e2e\/(?<rest>[\w.-]+(?:\/[\w.-]+)*\.(?:ts|mjs|js))|(?<![\w.])e2e\(\s*["'`](?<call>[\w.-]+(?:\/[\w.-]+)*\.(?:ts|mjs|js))["'`]\s*\)/gu;

/**
 * @param {string} entry リポジトリのルートからのパス（ファイルかディレクトリ）
 * @returns {string[]}
 */
const filesUnder = (entry) => {
  const full = path.join(repositoryRoot, entry);
  if (!existsSync(full)) {
    return [];
  }
  return statSync(full).isDirectory()
    ? readdirSync(full, { recursive: true, withFileTypes: true })
        .filter((child) => child.isFile() && !child.parentPath.includes("node_modules"))
        .map((child) => path.relative(repositoryRoot, path.join(child.parentPath, child.name)))
    : [entry];
};

/**
 * 存在しない E2E のファイルを指す参照を返す。
 * @param {string} file 参照の書かれたファイル
 * @param {string} text
 * @param {(rest: string) => boolean} exists e2e/ からの相対パスが実在するか
 * @returns {string[]}
 */
const staleReferences = (file, text, exists) =>
  [...text.matchAll(e2eFile)].flatMap(({ 0: reference, groups }) => {
    const rest = String(groups?.rest ?? groups?.call);
    // 認証の保存先は、実行で作られるのでリポジトリにない。
    return rest.startsWith(".auth/") || exists(rest) ? [] : [`${file}: ${reference}`];
  });

describe("docs、スキル、検査が指す E2E のファイル", () => {
  it("実在する", () => {
    const stale = referring
      .flatMap((entry) => filesUnder(entry))
      .filter((file) => !file.startsWith(historical))
      .flatMap((file) =>
        staleReferences(file, readFileSync(path.join(repositoryRoot, file), "utf8"), (rest) =>
          existsSync(path.join(e2eRoot, rest)),
        ),
      );

    expect(stale).toStrictEqual([]);
  });

  it.each([
    ["e2e/each-test.ts を読む", ["support/each-test.ts"], ["e2e/each-test.ts"]],
    [
      "frontend/apps/web/e2e/logout.spec.ts が確かめる",
      ["specs/logout.spec.ts"],
      ["frontend/apps/web/e2e/logout.spec.ts"],
    ],
    ["e2e/support/each-test.ts を読む", ["support/each-test.ts"], []],
    ["docs/e2e/testing-strategy.md を読む", [], []],
    ["e2e/.auth/user.json に保存する", [], []],
    [
      'await e2e("support/api.ts") と e2e("support/fixtures.ts")',
      ["support/fixtures.ts"],
      ['e2e("support/api.ts")'],
    ],
    [
      'import("../../../../frontend/apps/web/e2e/page-objects/order-page.ts")',
      [],
      ["frontend/apps/web/e2e/page-objects/order-page.ts"],
    ],
    ['await loade2e("support/api.ts")', [], []],
  ])("%s の参照を判定する", (text, existing, expected) => {
    expect(
      staleReferences("docs/example.md", text, (rest) => existing.includes(rest)).map((line) =>
        line.replace("docs/example.md: ", ""),
      ),
    ).toStrictEqual(expected);
  });
});
