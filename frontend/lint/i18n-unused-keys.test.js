import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

const webRoot = fileURLToPath(new URL("../apps/web", import.meta.url));
const srcRoot = path.join(webRoot, "src");
const catalogPath = path.join(srcRoot, "i18n/locales/ja.json");

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isRecord = (value) => typeof value === "object" && value !== null;

/**
 * message catalog の葉の key を、`a.b.c` の形で返す。
 * @param {Record<string, unknown>} node
 * @param {string} prefix
 * @returns {string[]}
 */
const flattenKeys = (node, prefix = "") =>
  Object.entries(node).flatMap(([name, value]) =>
    isRecord(value) ? flattenKeys(value, `${prefix}${name}.`) : [`${prefix}${name}`],
  );

/**
 * どのソースにも文字列 literal として現れない key を返す。
 * 動的に組み立てた key（`role.${name}`）は、literal として現れないので使用中とみなさない。区分値は、key の対応表に literal で書く。
 * @param {string[]} keys
 * @param {string[]} sources
 * @returns {string[]}
 */
const unusedKeys = (keys, sources) =>
  keys.filter(
    (key) => !sources.some((source) => new RegExp(`["'\`]${key}["'\`]`, "u").test(source)),
  );

/** @returns {string[]} アプリのソース（テストと message catalog を除く） */
const appSources = () =>
  readdirSync(srcRoot, { recursive: true, withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        /\.(?:ts|tsx)$/u.test(entry.name) &&
        !/\.test\.(?:ts|tsx)$/u.test(entry.name) &&
        !entry.name.endsWith(".d.ts") &&
        !entry.parentPath.includes(`${path.sep}testing`),
    )
    .map((entry) => readFileSync(path.join(entry.parentPath, entry.name), "utf8"));

describe("message catalog の key", () => {
  it("使われない key を検出する", () => {
    expect(unusedKeys(["a.used", "a.unused"], [`t("a.used")`])).toStrictEqual(["a.unused"]);
    expect(unusedKeys(["role.admin"], [String.raw`t(\`role.\${name}\`)`])).toStrictEqual([
      "role.admin",
    ]);
  });

  it("ja.json のすべての key が、アプリのソースで使われている", () => {
    /** @type {unknown} */
    const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
    const keys = isRecord(catalog) ? flattenKeys(catalog) : [];

    expect(unusedKeys(keys, appSources())).toStrictEqual([]);
  });
});
