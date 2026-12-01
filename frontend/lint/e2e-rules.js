// E2E の spec の書き方の規則（docs/e2e/testing-strategy.md）。Oxlint の JS plugin API は alpha である。

// ponytail: 名前が Page で終わるクラスをページオブジェクトとみなす。別名で import したクラスは見逃す。
// 見逃しが起きたら、import 元が ./<画面>-page.ts かで判定する規則に移す。
export const noNewPageObject = {
  meta: {
    messages: {
      newPageObject:
        "Do not create a page object in a spec. Receive it as a fixture from fixtures.ts (docs/e2e/testing-strategy.md#ページオブジェクト).",
    },
    schema: [],
  },
  create(context) {
    return {
      NewExpression(node) {
        if (node.callee.type === "Identifier" && String(node.callee.name).endsWith("Page")) {
          context.report({ node, messageId: "newPageObject" });
        }
      },
    };
  },
};

// each-test.ts の前後の処理を全テストに効かせるため、test は fixtures.ts から受け取り、spec で広げない。
export const useSharedTest = {
  meta: {
    messages: {
      sharedTest:
        "Import test from ./fixtures and do not extend it in a spec. Put fixtures in fixtures.ts and per-test setup and teardown in each-test.ts (docs/e2e/testing-strategy.md#準備と後片付け).",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value !== "@playwright/test" || node.importKind === "type") {
          return;
        }
        for (const specifier of node.specifiers) {
          if (specifier.type === "ImportSpecifier" && specifier.imported.name === "test") {
            context.report({ node: specifier, messageId: "sharedTest" });
          }
        }
      },
      CallExpression(node) {
        if (node.callee.type === "MemberExpression" && node.callee.property.name === "extend") {
          context.report({ node, messageId: "sharedTest" });
        }
      },
    };
  },
};

const e2eRules = {
  meta: { name: "e2e" },
  rules: { "no-new-page-object": noNewPageObject, "use-shared-test": useSharedTest },
};

export default e2eRules;
