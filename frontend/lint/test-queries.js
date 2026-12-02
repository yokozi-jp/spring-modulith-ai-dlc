// テストで要素を探す書き方の規則（docs/frontend/testing.md）。
// Oxlint の JS plugin API は alpha である。
export const noTestId = {
  meta: {
    messages: {
      testId:
        "Query by role, label or text (getByRole, getByLabelText, getByText) instead of a test id (docs/frontend/testing.md).",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type === "JSXIdentifier" && node.name.name === "data-testid") {
          context.report({ node, messageId: "testId" });
        }
      },
      CallExpression(node) {
        const callee = node.callee.type === "MemberExpression" ? node.callee.property : node.callee;
        if (callee?.type === "Identifier" && String(callee.name).endsWith("ByTestId")) {
          context.report({ node: callee, messageId: "testId" });
        }
      },
    };
  },
};

const testQueries = {
  meta: { name: "test-queries" },
  rules: { "no-test-id": noTestId },
};

export default testQueries;
