import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

const srcRoot = fileURLToPath(new URL("../apps/web/src", import.meta.url));
const featuresRoot = `${srcRoot}/features`;
const roleDirectories = new Set(["pages", "components", "hooks"]);

/** @typedef {{ directory: string | undefined, depth: number, name: string, isTest: boolean, isPage: boolean }} Entry */

/** @type {Array<{ applies: (entry: Entry) => boolean, message: string }>} */
const rules = [
  {
    applies: ({ depth }) => depth === 0,
    message: "features/ の直下には feature のディレクトリだけを置く",
  },
  {
    applies: ({ directory, name }) => directory === undefined && name.endsWith(".tsx"),
    message: "feature の直下に .tsx を置かない。画面は pages/、component は components/ へ置く",
  },
  {
    applies: ({ directory }) => directory !== undefined && !roleDirectories.has(directory),
    message: "feature の直下のディレクトリは pages、components、hooks だけにする",
  },
  {
    applies: ({ directory, depth }) =>
      (directory === "pages" || directory === "hooks") && depth > 2,
    message: "pages/ と hooks/ の下にサブディレクトリを作らない",
  },
  {
    applies: ({ directory, isPage }) => isPage && directory !== "pages",
    message: "*-page.tsx は pages/ に置く",
  },
  {
    applies: ({ directory, isPage, isTest }) => directory === "pages" && !isPage && !isTest,
    message: "pages/ に置くのは *-page.tsx とテストだけにする",
  },
  {
    applies: ({ directory, isTest, name }) =>
      directory === "hooks" && !isTest && !/^use-.+\.ts$/u.test(name),
    message: "hooks/ に置くのは use-*.ts とテストだけにする",
  },
];

/**
 * feature の配置の違反を返す。ファイル名で決まる規則は lint では書けないため、パスの一覧に対して検査する。
 * @param {string[]} files features/ からの相対パス（orders/pages/orders-page.tsx など）
 * @returns {string[]}
 */
function layoutViolations(files) {
  return files.flatMap((file) => {
    const [, ...inFeature] = file.split("/");
    const name = inFeature.at(-1) ?? file;
    /** @type {Entry} */
    const entry = {
      directory: inFeature.length > 1 ? inFeature[0] : undefined,
      depth: inFeature.length,
      name,
      isTest: /\.test\.tsx?$/u.test(name),
      isPage: name.endsWith("-page.tsx"),
    };
    const broken = rules.find(({ applies }) => applies(entry));
    return broken ? [`${file}: ${broken.message}`] : [];
  });
}

// Hook は component のテストを通して確かめるため、検査の対象にしない（docs/frontend/test-strategy.md）。
/** @type {Record<string, string>} */
const untestedModules = {
  "features/orders/order-status.ts":
    "表示名は form.test.ts が、一覧の引数は orders-page.test.tsx の絞り込みが確かめる",
  "features/orders/schemas.ts": "送信時の検証の文言を order-new-page.test.tsx が欄ごとに確かめる",
  "features/orders/server-errors.ts":
    "400 の errors の振り分けを order-new-page.test.tsx の「400 の errors」が確かめる",
};

/** @param {string} root */
function filesUnder(root) {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`.slice(root.length + 1));
}

/**
 * @param {string[]} files
 * @returns {string[]}
 */
function modulesWithoutTest(files) {
  const present = new Set(files);
  return files.filter(
    (file) =>
      /^(?:features\/[^/]+|lib)\/[^/]+\.ts$/u.test(file) &&
      !/\.(?:test|d)\.ts$/u.test(file) &&
      !present.has(file.replace(/\.ts$/u, ".test.ts")),
  );
}

describe("module のテストファイル", () => {
  it("features/<feature>/ と lib/ の直下の module は、隣に .test.ts を持つか、例外の一覧に理由とともに載る", () => {
    expect(modulesWithoutTest(filesUnder(srcRoot)).toSorted()).toStrictEqual(
      Object.keys(untestedModules).toSorted(),
    );
  });

  it.each([
    [["features/orders/form.ts"], ["features/orders/form.ts"]],
    [["lib/notice.ts"], ["lib/notice.ts"]],
    [["features/orders/form.ts", "features/orders/form.test.ts"], []],
    [["features/orders/hooks/use-order-detail.ts", "features/orders/pages/orders-page.tsx"], []],
    [["features/orders/form.test.ts", "lib/notice.test.ts", "i18n/index.ts"], []],
  ])("%j のうち %j をテストのない module とする", (files, expected) => {
    expect(modulesWithoutTest(files)).toStrictEqual(expected);
  });
});

describe("feature のファイルの配置", () => {
  it("実際の features/ は配置の規則に従う", () => {
    const files = filesUnder(featuresRoot);

    expect(files.length).toBeGreaterThan(0);
    expect(layoutViolations(files)).toStrictEqual([]);
  });

  describe("規則の範囲", () => {
    it.each([
      "orders/form.ts",
      "orders/form.test.ts",
      "orders/pages/orders-page.tsx",
      "orders/pages/order-detail-failures.test.tsx",
      "orders/components/orders-table.tsx",
      "orders/hooks/use-order-detail.ts",
      "orders/hooks/use-order-detail.test.ts",
    ])("%s を許可する", (file) => {
      expect(layoutViolations([file])).toStrictEqual([]);
    });

    it.each([
      "orders/orders-page.tsx",
      "orders/orders-table.tsx",
      "orders/utils/format.ts",
      "orders/components/orders-page.tsx",
      "orders/hooks/orders-page.tsx",
      "orders/pages/orders-table.tsx",
      "orders/hooks/format.ts",
      "orders/pages/sub/orders-page.tsx",
      "orders/hooks/sub/use-orders.ts",
      "stray-page.tsx",
    ])("%s を禁止する", (file) => {
      expect(layoutViolations([file])).toHaveLength(1);
    });
  });
});
