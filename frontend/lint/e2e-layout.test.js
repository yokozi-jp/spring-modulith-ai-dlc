import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

const e2eRoot = fileURLToPath(new URL("../apps/web/e2e", import.meta.url));

// 各ディレクトリが import してよいディレクトリ（docs/e2e/testing-strategy.md#配置と構成）。
// ../ の import を禁じる import/no-relative-parent-imports は e2e/ で外しているので、向きはここで止める。
/** @type {Record<string, string[]>} */
const allowedImports = {
  specs: ["support", "page-objects"],
  setup: ["support"],
  "page-objects": ["support"],
  support: ["support", "page-objects"],
};
const layerNames = Object.keys(allowedImports);
// ファイル名で置き場所が決まるもの。ここに当たらない .ts は support/ に置く。
// 置き場所を取り違えると、playwright.config.ts の testMatch や lint の対象から外れる。
/** @type {Array<[string, RegExp]>} */
const suffixes = [
  ["specs", /\.spec\.ts$/u],
  ["setup", /\.setup\.ts$/u],
  ["page-objects", /-page\.ts$/u],
];

/** @param {string} name */
const ownerOf = (name) => suffixes.find(([, suffix]) => suffix.test(name))?.[0] ?? "support";

/** @param {string} root */
const filesUnder = (root) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`.slice(root.length + 1))
    // 認証の保存先。コミットしない（frontend/.gitignore）。
    .filter((file) => !file.startsWith(".auth/"));

/** @typedef {{ directory: string, depth: number, name: string }} Entry */

/** @type {Array<{ applies: (entry: Entry) => boolean, message: (entry: Entry) => string }>} */
const placementRules = [
  {
    applies: ({ depth }) => depth === 0,
    message: () => `e2e/ の直下にファイルを置かない。${layerNames.join("、")} のどれかへ置く`,
  },
  {
    applies: ({ directory, depth }) => depth > 0 && !layerNames.includes(directory),
    message: () => `e2e/ の直下のディレクトリは ${layerNames.join("、")} だけにする`,
  },
  {
    applies: ({ directory, depth }) => depth > 1 && layerNames.includes(directory),
    message: () => "ディレクトリの下にサブディレクトリを作らない",
  },
  {
    applies: ({ name }) => !name.endsWith(".ts"),
    message: () => "E2E のファイルは .ts にする",
  },
  {
    applies: ({ directory, depth, name }) =>
      depth === 1 && layerNames.includes(directory) && ownerOf(name) !== directory,
    message: ({ name }) => `${name} は ${ownerOf(name)}/ に置く`,
  },
];

/**
 * @param {string} file e2e/ からの相対パス
 * @returns {string[]}
 */
const placementViolations = (file) => {
  const [directory, ...rest] = file.split("/");
  const entry = { directory, depth: rest.length, name: file.split("/").at(-1) ?? file };
  const broken = placementRules.find(({ applies }) => applies(entry));
  return broken ? [`${file}: ${broken.message(entry)}`] : [];
};

// from "..." に加え、import "..." と import("...") も読む。
const relativeImport = /(?:\bfrom\s*|\bimport\s*\(?\s*)"(?<specifier>\.[^"]*)"/gu;

/**
 * @param {string} file e2e/ からの相対パス
 * @param {string} source
 * @returns {string[]}
 */
const importViolations = (file, source) => {
  const [directory] = file.split("/");
  const allowed = allowedImports[directory] ?? layerNames;
  return [...source.matchAll(relativeImport)].flatMap(({ groups }) => {
    const [target] = path.posix.join(path.posix.dirname(file), groups.specifier).split("/");
    return allowed.includes(target)
      ? []
      : [
          `${file}: ${directory}/ から ${target}/ を import しない（import してよいのは ${allowed.join("、")}）: ${groups.specifier}`,
        ];
  });
};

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
    "support/notes.md",
  ])("%s を拒否する", (file) => {
    expect(placementViolations(file)).toHaveLength(1);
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
    ["specs/a.spec.ts", 'import { x } from "../../src/main";'],
    ["specs/a.spec.ts", 'import "../../src/main";'],
    ["specs/a.spec.ts", 'const m = await import("../../src/main");'],
    ["setup/a.setup.ts", 'import { P } from "../page-objects/order-list-page";'],
    ["page-objects/a-page.ts", 'import { x } from "./b-page.ts";'],
    ["support/fixtures.ts", 'import { x } from "../specs/a.spec.ts";'],
  ])("%s の %s を拒否する", (file, source) => {
    expect(importViolations(file, source)).toHaveLength(1);
  });
});
