import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vite-plus/test";

import { noDataTransferHtml, noJsxSrcDoc } from "./local-security.js";

const checkAttribute = (name) => {
  const report = vi.fn();
  const visitor = noJsxSrcDoc.create({ report });

  visitor.JSXAttribute({ name: { type: "JSXIdentifier", name } });

  return report;
};

/**
 * fixture をプロジェクトの lint 設定で lint し、終了コードと出力を返す。
 * @param {string} fileName
 * @param {string} source
 */
const lintSource = (fileName, source) => {
  const directory = mkdtempSync(path.join(tmpdir(), "frontend-security-lint-"));
  const fixture = path.join(directory, fileName);

  try {
    writeFileSync(fixture, source);
    const { error, status, stdout, stderr } = spawnSync("vp", ["lint", fixture, "--no-ignore"], {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      encoding: "utf8",
    });
    return { error, status, output: `${stdout}\n${stderr}` };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

describe("local-security/no-jsx-srcdoc", () => {
  it("srcDoc 属性を禁止する", () => {
    expect(checkAttribute("srcDoc")).toHaveBeenCalledOnce();
  });

  it("通常の JSX 属性を許可する", () => {
    expect(checkAttribute("src")).not.toHaveBeenCalled();
  });
});

const literal = (value) => ({ type: "Literal", value });
const template = (cooked) => ({
  type: "TemplateLiteral",
  expressions: [],
  quasis: [{ value: { cooked } }],
});
const member = (name) => ({
  type: "MemberExpression",
  computed: false,
  property: { type: "Identifier", name },
});
const computedMember = (property) => ({ type: "MemberExpression", computed: true, property });

const checkCall = (callee, args) => {
  const report = vi.fn();
  const visitor = noDataTransferHtml.create({ report });

  visitor.CallExpression({ callee, arguments: args });

  return report;
};

describe("local-security/no-data-transfer-html", () => {
  it.each([
    ['getData("text/html")', member("getData"), [literal("text/html")]],
    ['大文字を含む getData("Text/HTML")', member("getData"), [literal("Text/HTML")]],
    ["式のない template の getData(`text/html`)", member("getData"), [template("text/html")]],
    ['["getData"]("text/html")', computedMember(literal("getData")), [literal("text/html")]],
    ["引数によらず getAsString(callback)", member("getAsString"), [{ type: "Identifier" }]],
  ])("%s を禁止する", (_label, callee, args) => {
    expect(checkCall(callee, args)).toHaveBeenCalledOnce();
  });

  it.each([
    ['getData("text/plain")', member("getData"), [literal("text/plain")]],
    ['getData("Files")', member("getData"), [literal("Files")]],
    ["引数が変数の getData(format)", member("getData"), [{ type: "Identifier", name: "format" }]],
    [
      "text/html の後に埋め込み式を続けた template を渡す getData",
      member("getData"),
      [
        {
          type: "TemplateLiteral",
          expressions: [{ type: "Identifier", name: "suffix" }],
          quasis: [{ value: { cooked: "text/html" } }, { value: { cooked: "" } }],
        },
      ],
    ],
    [
      '変数の key の [getData]("text/html")',
      computedMember({ type: "Identifier", name: "getData" }),
      [literal("text/html")],
    ],
    [
      '関数の呼び出しの getData("text/html")',
      { type: "Identifier", name: "getData" },
      [literal("text/html")],
    ],
  ])("%s を許可する", (_label, callee, args) => {
    expect(checkCall(callee, args)).not.toHaveBeenCalled();
  });

  it("プロジェクトの lint 設定で、DataTransfer の text/html を読む書き方をすべて報告する", () => {
    const result = lintSource(
      "data-transfer-html.ts",
      [
        'export const dropped = (event: DragEvent): string | undefined => event.dataTransfer?.getData("Text/HTML");',
        "export const pasted = (event: ClipboardEvent): string | undefined => event.clipboardData?.getData(`text/html`);",
        'export const bracket = (data: DataTransfer): string => data["getData"]("text/html");',
        "export const item = (entry: DataTransferItem, read: (value: string) => void): void => {",
        "  entry.getAsString(read);",
        "};",
        "",
      ].join("\n"),
    );

    expect(result.error).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(result.output.match(/local-security\(no-data-transfer-html\)/gu)).toHaveLength(4);
  });

  it("プロジェクトの lint 設定で、files と text/plain の読み出しを許可する", () => {
    const result = lintSource(
      "data-transfer-files.ts",
      [
        "export const droppedFiles = (event: DragEvent): FileList | undefined => event.dataTransfer?.files;",
        "export const pastedText = (event: ClipboardEvent): string | undefined =>",
        '  event.clipboardData?.getData("text/plain");',
        "",
      ].join("\n"),
    );

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
  });
});

describe("HTML sink の制限", () => {
  it("プロジェクトの lint 設定で window.DOMParser のような修飾した参照を禁止する", () => {
    const result = lintSource(
      "qualified-dom-parser.ts",
      'export const parseHtml = (input: string) => new window.DOMParser().parseFromString(input, "text/html");\n',
    );

    expect(result.error).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("no-restricted-properties");
  });
});
