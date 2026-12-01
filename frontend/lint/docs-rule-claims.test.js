import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadConfigFromFile } from "vite-plus";
import { describe, expect, it } from "vite-plus/test";

const frontendRoot = fileURLToPath(new URL("..", import.meta.url));
const docsRoot = path.join(frontendRoot, "..", "docs", "frontend");
const claimPattern = /［Oxlint で検査：(?<list>[^］]+)］/gu;
const disabled = new Set(["off", "allow"]);

/**
 * @param {string} directory
 * @returns {string[]}
 */
const markdownIn = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return markdownIn(entryPath);
    }
    return entry.name.endsWith(".md") ? [entryPath] : [];
  });

/** docs の「［Oxlint で検査：規則、規則］」に書かれた規則名を、書いたファイルごとに集める。 */
const claimedRules = () =>
  markdownIn(docsRoot).flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(claimPattern)].flatMap(({ groups }) =>
      String(groups?.list)
        .split("、")
        .map((item) => ({
          file: path.relative(path.join(frontendRoot, ".."), file),
          rule: item.replace(/[（。].*$/u, "").trim(),
        })),
    ),
  );

/** @param {unknown} setting */
const isEnabled = (setting) => {
  const level = Array.isArray(setting) ? setting[0] : setting;
  return typeof level === "string" && !disabled.has(level);
};

describe("docs の「Oxlint で検査」の主張", () => {
  it("書かれた規則が、lint の設定で有効である", async () => {
    const printed = spawnSync("vp", ["lint", "--print-config"], {
      cwd: frontendRoot,
      encoding: "utf8",
    });
    const resolved = JSON.parse(printed.stdout).rules;
    const loaded = await loadConfigFromFile(
      { command: "build", mode: "test" },
      "vite.config.ts",
      frontendRoot,
    );
    const { rules = {}, overrides = [] } = loaded?.config.lint ?? {};
    const configured = [rules, ...overrides.map((override) => override.rules ?? {})];
    const claims = claimedRules();

    expect(claims.length).toBeGreaterThan(0);
    const unenforced = claims.filter(
      ({ rule }) => !isEnabled(resolved[rule]) && !configured.some((set) => isEnabled(set[rule])),
    );
    expect(
      unenforced,
      "docs の「Oxlint で検査」が、有効でない規則を挙げている。規則を有効にするか、［自分で点検］に直す。",
    ).toStrictEqual([]);
  });
});
