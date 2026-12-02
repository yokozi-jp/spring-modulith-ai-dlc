// ponytail: OxlintのJS plugin APIはalpha。組み込みのno-restricted-syntaxが入ったら置き換える。
// func-style の "expression" は、関数式と export default の関数宣言を許すので、アロー関数に限るために補う。
export const arrowOnly = {
  meta: {
    messages: {
      expression: "Write a named function as an arrow function: const name = (...): T => { ... }.",
      defaultExport:
        "Write the default export as an arrow function assigned to a const, then export it.",
    },
    schema: [],
  },
  create(context) {
    return {
      VariableDeclarator(node) {
        if (node.init?.type === "FunctionExpression") {
          context.report({ node: node.init, messageId: "expression" });
        }
      },
      ExportDefaultDeclaration(node) {
        if (node.declaration.type === "FunctionDeclaration") {
          context.report({ node: node.declaration, messageId: "defaultExport" });
        }
      },
    };
  },
};

const functionStyle = {
  meta: { name: "function-style" },
  rules: { "arrow-only": arrowOnly },
};

export default functionStyle;
