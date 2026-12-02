// ponytail: 要素を名前（Link、a、Button、button）だけで判定する。別名で import した component は見逃す。
// render に渡す関数は、直接返す JSX だけを見る。変数に入れてから返す要素や、条件演算子で返す要素は見逃す。
// 見逃しが起きたら、import の解決元（@tanstack/react-router、@frontend/ui/button）で判定する規則に移す。
// Oxlint の JS plugin API は alpha である。
const linkNames = new Set(["Link", "a"]);
const buttonNames = new Set(["Button", "button"]);
const functionTypes = new Set(["ArrowFunctionExpression", "FunctionExpression"]);

const elementName = (openingElement) =>
  openingElement?.name?.type === "JSXIdentifier" ? String(openingElement.name.name) : "";

// render は要素と、要素を返す関数（`(props) => <Link {...props} />`）のどちらも受け取る。
// AST は型を持たず some() の戻り値も any になるため、strict-boolean-expressions に合わせて true と比べる。
/** @returns {boolean} */
const rendersLink = (expression) => {
  if (expression?.type === "JSXElement") {
    return linkNames.has(elementName(expression.openingElement));
  }
  if (!functionTypes.has(String(expression?.type))) {
    return false;
  }
  if (expression.body?.type !== "BlockStatement") {
    return rendersLink(expression.body);
  }
  return (
    expression.body.body.some(
      (statement) => statement.type === "ReturnStatement" && rendersLink(statement.argument),
    ) === true
  );
};

const isInsideLink = (node) => {
  let current = node.parent;
  while (current !== undefined && current !== null) {
    if (current.type === "JSXElement" && linkNames.has(elementName(current.openingElement))) {
      return true;
    }
    current = current.parent;
  }
  return false;
};

export const noButtonInLink = {
  meta: {
    messages: {
      nested: "Do not put a button inside a link. Style the link with buttonVariants instead.",
      render:
        "Do not pass a link to render of Button; Base UI overrides its role to button. Style the link with buttonVariants instead.",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (!buttonNames.has(elementName(node))) {
          return;
        }
        if (isInsideLink(node)) {
          context.report({ node, messageId: "nested" });
        }
        for (const attribute of node.attributes) {
          if (
            attribute.type === "JSXAttribute" &&
            attribute.name.name === "render" &&
            rendersLink(attribute.value?.expression)
          ) {
            context.report({ node: attribute, messageId: "render" });
          }
        }
      },
    };
  },
};

// shadcn の部品がある素の要素。部品を使うと、見た目と aria-invalid の扱いがアプリ全体で揃う。
// 足りない要素の部品は、packages/ui へ `vp exec shadcn add` で足してから、この表に載せる。
// 表の部品が packages/ui から export され、jsx-a11y.components が同じ要素へ対応づけていることは、lint/workspace-layout.test.js が確かめる。
export const rawElementReplacements = new Map([
  ["input", { component: "Input", module: "input" }],
  ["select", { component: "NativeSelect", module: "native-select" }],
  ["option", { component: "NativeSelectOption", module: "native-select" }],
  ["label", { component: "Label", module: "label" }],
  ["fieldset", { component: "FieldSet", module: "field" }],
  ["legend", { component: "FieldLegend", module: "field" }],
  ["table", { component: "Table", module: "table" }],
  ["thead", { component: "TableHeader", module: "table" }],
  ["tbody", { component: "TableBody", module: "table" }],
  ["tr", { component: "TableRow", module: "table" }],
  ["th", { component: "TableHead", module: "table" }],
  ["td", { component: "TableCell", module: "table" }],
]);

// type="hidden" と type={"hidden"} のどちらも、見えない input として部品の見た目が要らない。
const isHiddenInput = (node) =>
  node.attributes.some(
    (attribute) =>
      attribute.type === "JSXAttribute" &&
      attribute.name.name === "type" &&
      (attribute.value?.value ?? attribute.value?.expression?.value) === "hidden",
  ) === true;

export const noRawElement = {
  meta: {
    messages: {
      raw: "Use {{component}} from @frontend/ui/{{module}} instead of a raw <{{element}}>. If the component does not exist yet, add it to packages/ui with `vp exec shadcn add`.",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        const element = elementName(node);
        const replacement = rawElementReplacements.get(element);
        if (replacement === undefined || isHiddenInput(node)) {
          return;
        }
        context.report({ node, messageId: "raw", data: { element, ...replacement } });
      },
    };
  },
};

const uiComposition = {
  meta: { name: "ui-composition" },
  rules: { "no-button-in-link": noButtonInLink, "no-raw-element": noRawElement },
};

export default uiComposition;
