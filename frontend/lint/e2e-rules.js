// E2E の spec の書き方の規則（docs/e2e/testing-strategy.md）。Oxlint の JS plugin API は alpha である。

const pageObjectFile = /-page(?:\.ts)?$/u;

// ページオブジェクトは、spec が fixture で受け取る。値としての import は、new で作る使い方につながる。
export const noPageObjectImport = {
  meta: {
    messages: {
      pageObjectImport:
        "Do not import a page object as a value in a spec. Receive it as a fixture from ../support/fixtures, and import its class only as a type (docs/e2e/testing-strategy.md#ページオブジェクト).",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (pageObjectFile.test(String(node.source.value)) && node.importKind !== "type") {
          context.report({ node, messageId: "pageObjectImport" });
        }
      },
    };
  },
};

const isTest = (specifier) =>
  (specifier.imported ?? specifier.local)?.name === "test" && specifier.importKind !== "type";

// each-test.ts の前後の処理を全テストに効かせるため、test は fixtures.ts から受け取る。
export const useSharedTest = {
  meta: {
    messages: {
      sharedTest:
        "Import test from ../support/fixtures, not from @playwright/test. Put fixtures in fixtures.ts and per-test setup and teardown in each-test.ts (docs/e2e/testing-strategy.md#準備と後片付け).",
    },
    schema: [],
  },
  create(context) {
    const check = (node) => {
      if (node.source?.value !== "@playwright/test" || node.importKind === "type") {
        return;
      }
      for (const specifier of node.specifiers ?? []) {
        if (isTest(specifier)) {
          context.report({ node: specifier, messageId: "sharedTest" });
        }
      }
    };
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration(node) {
        if (node.source.value === "@playwright/test" && node.exportKind !== "type") {
          context.report({ node, messageId: "sharedTest" });
        }
      },
    };
  },
};

const e2eRules = {
  meta: { name: "e2e" },
  rules: { "no-page-object-import": noPageObjectImport, "use-shared-test": useSharedTest },
};

export default e2eRules;
