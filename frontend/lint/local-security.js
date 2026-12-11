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

// 型の注記とoptional chainを外す。括弧はASTに残らない。
const wrappers = new Set([
  "TSAsExpression",
  "TSNonNullExpression",
  "TSSatisfiesExpression",
  "ChainExpression",
]);

// computedのmemberはkeyの文字列を読む。memberでない式はpropertyを持たないのでundefinedになる。
/** @returns {string | undefined} */
const calledName = (callee) => {
  let target = callee;
  while (wrappers.has(String(target.type))) {
    target = target.expression;
  }
  return target.type === "MemberExpression" && target.computed === false
    ? String(target.property.name)
    : staticString(target.property);
};

// ponytail: 関数の名前と、静的なtext/htmlの引数だけで見分ける。
// 変数に入れたformat、"text/" + "html"、String.raw、call、bind、Reflect.apply、分割代入で取り出したgetData、非同期のClipboard API（ClipboardItem.getType("text/html")）は検出しない。
// 取りこぼしが問題になったら、DataTransferの型を見る規則にする。
// DataTransferはgetDataのformatを小文字にしてから読むので、大文字と小文字を区別せずに比べる。
export const noDataTransferHtml = {
  meta: {
    messages: {
      forbidden:
        'Do not read getData("text/html") of a DataTransfer. Read dataTransfer.files only.',
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        if (
          calledName(node.callee) === "getData" &&
          staticString(node.arguments[0])?.toLowerCase() === "text/html"
        ) {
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
