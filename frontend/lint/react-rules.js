// ponytail: react から import した名前と、その default import の名前（React など）だけを追う。
// 自前の関数で包んだ Effect は見逃す。見逃しが起きたら、型情報を使う規則に移す。
// Oxlint の JS plugin API は alpha である。
const effectHooks = new Set([
  "useEffect",
  "useLayoutEffect",
  "useInsertionEffect",
  "useEffectEvent",
]);

const message =
  "Do not use Effects (ADR-088). Compute in render, handle in an event handler, use a ref callback, or useSyncExternalStore.";

const isReactSource = (node) => node?.source?.value === "react";

const nameOf = (node) => String(node?.name ?? node?.value);

export const noEffect = {
  meta: { messages: { effect: message }, schema: [] },
  create(context) {
    const reactBindings = new Set();
    const isReactBinding = (node) => node?.type === "Identifier" && reactBindings.has(node.name);
    return {
      ImportDefaultSpecifier(node) {
        if (isReactSource(node.parent)) {
          reactBindings.add(node.local.name);
        }
      },
      ImportSpecifier(node) {
        if (isReactSource(node.parent) && effectHooks.has(nameOf(node.imported))) {
          context.report({ node, messageId: "effect" });
        }
      },
      ExportSpecifier(node) {
        if (isReactSource(node.parent) && effectHooks.has(nameOf(node.local))) {
          context.report({ node, messageId: "effect" });
        }
      },
      MemberExpression(node) {
        if (
          isReactBinding(node.object) &&
          node.computed !== true &&
          effectHooks.has(nameOf(node.property))
        ) {
          context.report({ node, messageId: "effect" });
        }
      },
      VariableDeclarator(node) {
        if (!isReactBinding(node.init) || node.id?.type !== "ObjectPattern") {
          return;
        }
        for (const property of node.id.properties) {
          if (property.type === "Property" && effectHooks.has(nameOf(property.key))) {
            context.report({ node: property, messageId: "effect" });
          }
        }
      },
    };
  },
};

const assertionTypes = new Set(["TSAsExpression", "TSSatisfiesExpression"]);

/**
 * 関数の名前と、その Identifier を返す。関数宣言と名前付きの関数式は自身の名前を、変数に代入した関数は変数の名前を返す。
 * 変数への代入は、as と satisfies を外して見る。名前がなければ undefined を返す。
 */
export const functionNameOf = (node) => {
  let { id } = node;
  if (id?.type !== "Identifier") {
    let { parent } = node;
    while (assertionTypes.has(String(parent?.type))) {
      ({ parent } = parent);
    }
    id = parent?.type === "VariableDeclarator" ? parent.id : undefined;
  }
  return id?.type === "Identifier" ? { id, name: String(id.name) } : undefined;
};

const functionTypes = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"];

/** 関数宣言、関数式、アロー関数のすべてに同じ処理を当てる visitor を返す。 */
export const functionVisitor = (check) =>
  Object.fromEntries(functionTypes.map((type) => [type, check]));

// Hook の定義は、functionNameOf の名前が use で始まる関数を見る。
const hookName = /^use[A-Z]/u;

export const noHookDefinition = {
  meta: {
    messages: {
      hook: "Define custom Hooks only in features/<feature>/hooks/use-<name>.ts (docs/frontend/file-roles/feature-hook.md). Move this function there and import it.",
    },
    schema: [],
  },
  create(context) {
    return functionVisitor((node) => {
      const found = functionNameOf(node);
      if (found !== undefined && hookName.test(found.name)) {
        context.report({ node: found.id, messageId: "hook" });
      }
    });
  },
};

/** export した use で始まる名前の関数なら、その名前を返す。 */
const exportedHookName = (node) => {
  const found = functionNameOf(node);
  // 関数宣言は自身を、変数に代入した関数は変数宣言を、export が包む。
  const declaration = node.type === "FunctionDeclaration" ? node : found?.id.parent.parent;
  return found !== undefined &&
    hookName.test(found.name) &&
    declaration?.parent?.type === "ExportNamedDeclaration"
    ? found.name
    : undefined;
};

export const hookReturnsObject = {
  meta: {
    messages: {
      object:
        "Return an object literal from {{name}}: return { order, handleConfirm } (docs/frontend/file-roles/feature-hook.md). Do not return a generated hook result or a tuple.",
    },
    schema: [],
  },
  create(context) {
    const check = (owner, value, node) => {
      const name = exportedHookName(owner);
      if (name !== undefined && value.type !== "ObjectExpression") {
        context.report({ node, messageId: "object", data: { name } });
      }
    };
    return {
      ReturnStatement(node) {
        let owner = node.parent;
        while (
          owner !== undefined &&
          owner !== null &&
          !functionTypes.includes(String(owner.type))
        ) {
          owner = owner.parent;
        }
        if (owner !== undefined && owner !== null && node.argument !== null) {
          check(owner, node.argument, node);
        }
      },
      // 式を本体にしたアロー関数は、その式を返す。
      ArrowFunctionExpression(node) {
        if (node.body.type !== "BlockStatement") {
          check(node, node.body, node.body);
        }
      },
    };
  },
};

const reactRules = {
  meta: { name: "react-rules" },
  rules: {
    "no-effect": noEffect,
    "no-hook-definition": noHookDefinition,
    "hook-returns-object": hookReturnsObject,
  },
};

export default reactRules;
