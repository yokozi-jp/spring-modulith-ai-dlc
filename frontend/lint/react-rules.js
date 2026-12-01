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

// Hook の定義は、use で始まる名前の関数宣言と、その名前の変数に代入した arrow function と関数式を見る。
const hookName = /^use[A-Z]/u;

export const noHookDefinition = {
  meta: {
    messages: {
      hook: "Define custom Hooks only in features/<feature>/hooks/use-<name>.ts (docs/frontend/file-roles/feature-hook.md). Move this function there and import it.",
    },
    schema: [],
  },
  create(context) {
    const report = (id) => {
      const name = id?.type === "Identifier" ? id.name : undefined;
      if (typeof name === "string" && hookName.test(name)) {
        context.report({ node: id, messageId: "hook" });
      }
    };
    return {
      FunctionDeclaration(node) {
        report(node.id);
      },
      VariableDeclarator(node) {
        let { init } = node;
        while (init?.type === "TSAsExpression" || init?.type === "TSSatisfiesExpression") {
          init = init.expression;
        }
        if (init?.type === "ArrowFunctionExpression" || init?.type === "FunctionExpression") {
          report(node.id);
        }
      },
    };
  },
};

const reactRules = {
  meta: { name: "react-rules" },
  rules: { "no-effect": noEffect, "no-hook-definition": noHookDefinition },
};

export default reactRules;
