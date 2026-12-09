import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

const srcRoot = fileURLToPath(new URL("../apps/web/src", import.meta.url));
const localesRoot = path.join(srcRoot, "i18n/locales");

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
 * @param {string} locale
 * @returns {string[]} 読めなかったときは、空で通さずに投げる
 */
const catalogKeys = (locale) => {
  /** @type {unknown} */
  const catalog = JSON.parse(readFileSync(path.join(localesRoot, `${locale}.json`), "utf8"));
  if (!isRecord(catalog)) {
    throw new TypeError(`${locale}.json is not an object`);
  }
  return flattenKeys(catalog);
};

// 呼び出しは複数形の key の接尾辞を付けずに書く（`t("items", { count })`）。
const pluralSuffix = /_(?:zero|one|two|few|many|other)$/u;

/**
 * どのソースにも文字列 literal として現れない key を返す。
 * 動的に組み立てた key（`role.${name}`）は literal として現れないので使用中とみなさない。区分値は、key の対応表に literal で書く。
 * 上限：literal を文字列として探すので、`title` のような短い key は、同じ綴りの別の文字列（`role="status"` など）でも使用中になる。
 * @param {string[]} keys
 * @param {string[]} sources
 * @returns {string[]}
 */
const unusedKeys = (keys, sources) => {
  const all = sources.join("\n");
  return keys.filter((key) => {
    const used = key.replace(pluralSuffix, "");
    return !['"', "'", "`"].some((quote) => all.includes(`${quote}${used}${quote}`));
  });
};

/** @returns {string[]} アプリのソース（テストと message catalog を除く） */
const appSources = () =>
  readdirSync(srcRoot, { recursive: true, withFileTypes: true })
    .filter((entry) => {
      const relative = path.relative(srcRoot, path.join(entry.parentPath, entry.name));
      return (
        entry.isFile() &&
        /\.(?:ts|tsx)$/u.test(entry.name) &&
        !/\.test\.(?:ts|tsx)$/u.test(entry.name) &&
        !entry.name.endsWith(".d.ts") &&
        !relative.startsWith(`testing${path.sep}`)
      );
    })
    .map((entry) => readFileSync(path.join(entry.parentPath, entry.name), "utf8"));

describe("message catalog の key", () => {
  it("使われない key を検出する", () => {
    expect(unusedKeys(["a.used", "a.unused"], [`t("a.used")`])).toStrictEqual(["a.unused"]);
    expect(unusedKeys(["role.admin"], [String.raw`t(\`role.\${name}\`)`])).toStrictEqual([
      "role.admin",
    ]);
  });

  it("複数形の key は、接尾辞を除いた呼び出しで使用中とみなす", () => {
    expect(unusedKeys(["items_one", "items_other"], ['t("items", { count })'])).toStrictEqual([]);
  });

  it("ja.json のすべての key が、アプリのソースで使われている", () => {
    const keys = catalogKeys("ja");

    expect(keys.length).toBeGreaterThan(0);
    expect(unusedKeys(keys, appSources())).toStrictEqual([]);
  });

  it("en.json に、ja.json にない key がない", () => {
    const ja = new Set(catalogKeys("ja"));

    expect(catalogKeys("en").filter((key) => !ja.has(key))).toStrictEqual([]);
  });
});
