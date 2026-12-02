import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

const e2eRoot = fileURLToPath(new URL("../apps/web/e2e", import.meta.url));

// 各ディレクトリが置くファイルと、import してよいディレクトリ（docs/e2e/testing-strategy.md#配置と構成）。
// support と page-objects は Playwright の外から Node が直接 import するため、相対の import に .ts を付ける。
/** @type {Record<string, { file: RegExp, imports: string[], extension: boolean }>} */
const layers = {
  specs: { file: /\.spec\.ts$/u, imports: ["support", "page-objects"], extension: false },
  setup: { file: /\.setup\.ts$/u, imports: ["support"], extension: false },
  "page-objects": { file: /-page\.ts$/u, imports: ["support"], extension: true },
  support: { file: /\.ts$/u, imports: ["support", "page-objects"], extension: true },
};
const layerNames = Object.keys(layers);

/** @param {string} root */
const filesUnder = (root) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`.slice(root.length + 1))
    // 認証の保存先。コミットしない（frontend/.gitignore）。
    .filter((file) => !file.startsWith(".auth/"));

/** @param {string} file e2e/ からの相対パス */
const parse = (file) => {
  const [directory, ...rest] = file.split("/");
  return { directory, depth: rest.length, layer: layers[directory] };
};

// ファイル名で役割が決まるものは、置き場所を取り違えると playwright.config.ts の testMatch や lint の対象から外れる。
/** @type {Array<{ applies: (file: string, entry: ReturnType<typeof parse>) => boolean, message: (file: string) => string }>} */
const placementRules = [
  {
    applies: (_file, { depth }) => depth === 0,
    message: () =>
      "e2e/ の直下にファイルを置かない。specs/、setup/、page-objects/、support/ のどれかへ置く",
  },
  {
    applies: (_file, { depth, layer }) => depth > 0 && layer === undefined,
    message: () => `e2e/ の直下のディレクトリは ${layerNames.join("、")} だけにする`,
  },
  {
    applies: (_file, { depth, layer }) => depth > 1 && layer !== undefined,
    message: () => "specs/、setup/、page-objects/、support/ の下にサブディレクトリを作らない",
  },
  {
    applies: (file, { depth, directory }) =>
      depth === 1 && layers[directory] !== undefined && !layers[directory].file.test(file),
    message: (file) =>
      `${file.split("/")[0]}/ に置けるのは ${layers[file.split("/")[0]].file} に当たるファイルだけ`,
  },
  {
    applies: (file, { directory }) =>
      (file.endsWith(".spec.ts") && directory !== "specs") ||
      (file.endsWith(".setup.ts") && directory !== "setup") ||
      (file.endsWith("-page.ts") && directory !== "page-objects"),
    message: () => "*.spec.ts は specs/、*.setup.ts は setup/、*-page.ts は page-objects/ に置く",
  },
];

/**
 * @param {string} file e2e/ からの相対パス
 * @returns {string[]}
 */
const placementViolations = (file) => {
  const entry = parse(file);
  return placementRules
    .filter(({ applies }) => applies(file, entry))
    .map(({ message }) => `${file}: ${message(file)}`);
};

/**
 * @param {string} file e2e/ からの相対パス
 * @param {string} specifier
 * @returns {string | undefined}
 */
const importViolation = (file, specifier) => {
  const { directory, layer } = parse(file);
  const [target] = path.posix.join(path.posix.dirname(file), specifier).split("/");
  if (!layer.imports.includes(target)) {
    return `${directory}/ から ${target}/ を import しない（import してよいのは ${layer.imports.join("、")}）`;
  }
  return specifier.endsWith(".ts") === layer.extension
    ? undefined
    : `${directory}/ の相対の import は拡張子 .ts を${layer.extension ? "付ける" : "付けない"}`;
};

/**
 * @param {string} file e2e/ からの相対パス
 * @param {string} source
 * @returns {string[]}
 */
const importViolations = (file, source) =>
  parse(file).layer === undefined
    ? []
    : [...source.matchAll(/\bfrom\s+"(?<specifier>\.[^"]*)"/gu)].flatMap(({ groups }) => {
        const violation = importViolation(file, groups.specifier);
        return violation === undefined ? [] : [`${file}: ${violation}: ${groups.specifier}`];
      });

describe("E2E のファイルの配置", () => {
  const files = filesUnder(e2eRoot);

  it("実際の e2e/ は配置の規則に従う", () => {
    expect(files.length).toBeGreaterThan(0);
    expect(files.flatMap((file) => placementViolations(file))).toStrictEqual([]);
  });

  it("実際の e2e/ は import の向きと拡張子の規則に従う", () => {
    expect(
      files.flatMap((file) => importViolations(file, readFileSync(`${e2eRoot}/${file}`, "utf8"))),
    ).toStrictEqual([]);
  });

  it.each([
    "specs/home.spec.ts",
    "setup/auth.setup.ts",
    "page-objects/order-list-page.ts",
    "support/fixtures.ts",
  ])("%s を許可する", (file) => {
    expect(placementViolations(file)).toStrictEqual([]);
  });

  it.each([
    "home.spec.ts",
    "fixtures.ts",
    "helpers/api.ts",
    "specs/orders/home.spec.ts",
    "specs/fixtures.ts",
    "setup/home.spec.ts",
    "support/home.spec.ts",
    "support/auth.setup.ts",
    "support/order-list-page.ts",
    "page-objects/order-status.ts",
    "page-objects/home.spec.ts",
  ])("%s を拒否する", (file) => {
    expect(placementViolations(file)).not.toStrictEqual([]);
  });

  it.each([
    ["specs/a.spec.ts", 'import { x } from "../support/fixtures";'],
    ["specs/a.spec.ts", 'import type { P } from "../page-objects/order-list-page";'],
    ["setup/a.setup.ts", 'import { x } from "../support/environment";'],
    ["page-objects/a-page.ts", 'import type { S } from "../support/order-status.ts";'],
    ["support/fixtures.ts", 'import { P } from "../page-objects/order-list-page.ts";'],
    ["support/fixtures.ts", 'import { x } from "./environment.ts";'],
    ["support/fixtures.ts", 'import { x } from "@playwright/test";'],
  ])("%s の %s を許可する", (file, source) => {
    expect(importViolations(file, source)).toStrictEqual([]);
  });

  it.each([
    ["specs/a.spec.ts", 'import { x } from "./b.spec";'],
    ["specs/a.spec.ts", 'import { x } from "../support/fixtures.ts";'],
    ["setup/a.setup.ts", 'import { P } from "../page-objects/order-list-page";'],
    ["page-objects/a-page.ts", 'import { x } from "./b-page.ts";'],
    ["page-objects/a-page.ts", 'import { x } from "../support/fixtures";'],
    ["support/fixtures.ts", 'import { x } from "../specs/a.spec.ts";'],
    ["support/fixtures.ts", 'import { x } from "./environment";'],
  ])("%s の %s を拒否する", (file, source) => {
    expect(importViolations(file, source)).not.toStrictEqual([]);
  });
});
