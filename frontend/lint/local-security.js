// ponytail: OxlintのJS plugin APIはalpha。組み込みのJSX属性制限が追加されたら置き換える。
export const noJsxSrcDoc = {
  meta: {
    messages: { forbidden: "Use an iframe URL instead of rendering arbitrary HTML with srcDoc." },
    schema: [],
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type === "JSXIdentifier" && node.name.name === "srcDoc") {
          context.report({ node, messageId: "forbidden" });
        }
      },
    };
  },
};

/** @returns {string | undefined} */
const staticString = (node) => {
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) {
    return String(node.quasis[0]?.value.cooked);
  }
  return node?.type === "Literal" && typeof node.value === "string"
    ? String(node.value)
    : undefined;
};

/** @returns {string | undefined} */
const calledName = (callee) => {
  if (callee.type === "MemberExpression" && callee.computed === true) {
    return staticString(callee.property);
  }
  return callee.type === "MemberExpression" && callee.property.type === "Identifier"
    ? String(callee.property.name)
    : undefined;
};

// DataTransferはgetDataのformatを小文字にしてから読むので、大文字と小文字を区別せずに比べる。
// getAsStringはformatを引数に取らないので、呼び出しをすべて報告する。
export const noDataTransferHtml = {
  meta: {
    messages: {
      forbidden:
        "Do not read the text/html value of a DataTransfer (getData, getAsString). Read dataTransfer.files only.",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const name = calledName(node.callee);
        const isHtmlRead =
          name === "getData" && staticString(node.arguments[0])?.toLowerCase() === "text/html";
        if (isHtmlRead || name === "getAsString") {
          context.report({ node, messageId: "forbidden" });
        }
      },
    };
  },
};

const localSecurity = {
  meta: { name: "local-security" },
  rules: { "no-jsx-srcdoc": noJsxSrcDoc, "no-data-transfer-html": noDataTransferHtml },
};

export default localSecurity;
