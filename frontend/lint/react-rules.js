// oxlint-disable max-lines -- jsPlugin の react-rules の規則を 1 つの plugin の module に集めるため、行数で分割しない。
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

function isReactSource(node) {
  return node?.source?.value === "react";
}

function nameOf(node) {
  return String(node?.name ?? node?.value);
}

export const noEffect = {
  meta: { messages: { effect: message }, schema: [] },
  create(context) {
    const reactBindings = new Set();
    function isReactBinding(node) {
      return node?.type === "Identifier" && reactBindings.has(node.name);
    }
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

// func-style が宣言以外の関数を禁じるため、Hook の定義は関数宣言だけを見る。
const hookName = /^use[A-Z]/u;

export const noHookDefinition = {
  meta: {
    messages: {
      hook: "Define custom Hooks only in features/<feature>/hooks/use-<name>.ts (docs/frontend/file-roles/feature-hook.md). Move this function there and import it.",
    },
    schema: [],
  },
  create(context) {
    return {
      FunctionDeclaration(node) {
        const name = node.id?.name;
        if (typeof name === "string" && hookName.test(name)) {
          context.report({ node: node.id, messageId: "hook" });
        }
      },
    };
  },
};

const componentName = /^[A-Z]/u;
/** @returns {boolean} */
function isComponent(node) {
  return componentName.test(String(node.id?.name));
}

// 型注釈のない引数と、string などの keyword 型の引数は props ではないので見ない。
const propsTypes = new Set(["TSTypeReference", "TSTypeLiteral", "TSIntersectionType"]);

export const noPropsParameter = {
  meta: {
    messages: {
      props:
        "Destructure the props in the parameter list: function {{name}}({ a, b }: Props) (docs/frontend/file-roles/feature-component.md).",
    },
    schema: [],
  },
  create(context) {
    function check(node) {
      const name = String(node.id?.name);
      const [first] = node.params;
      if (
        isComponent(node) &&
        first?.type === "Identifier" &&
        propsTypes.has(String(first.typeAnnotation?.typeAnnotation?.type))
      ) {
        context.report({ node: first, messageId: "props", data: { name } });
      }
    }
    return { FunctionDeclaration: check, FunctionExpression: check };
  },
};

// ponytail: 変数に入れてから渡した options と、生成の関数を包んだ自前の関数は見逃す。
// AST は型を持たないため、strict-boolean-expressions に合わせて String() で包み、true と比べる。
/** @param {Set<string>} names */
function generatedImports(names) {
  return {
    ImportDeclaration(node) {
      if (String(node.source.value).startsWith("@frontend/api/endpoints/")) {
        for (const specifier of node.specifiers) {
          names.add(String(specifier.local.name));
        }
      }
    },
  };
}

/**
 * @param {Set<string>} names
 * @returns {boolean}
 */
function isInGeneratedCall(property, names) {
  let current = property;
  while (current.parent?.type === "ObjectExpression" || current.parent?.type === "Property") {
    current = current.parent;
  }
  const call = current.parent;
  return (
    call?.type === "CallExpression" &&
    call.callee.type === "Identifier" &&
    names.has(String(call.callee.name)) &&
    call.arguments.includes(current) === true
  );
}

/** @returns {string | undefined} */
function keyOf(property) {
  return property.computed === true ? undefined : nameOf(property.key);
}

/** @returns {string} */
function typeWithoutAssertion(node) {
  let current = node;
  while (current?.type === "TSAsExpression" || current?.type === "TSSatisfiesExpression") {
    current = current.expression;
  }
  return String(current?.type);
}

export const noHandwrittenQueryKey = {
  meta: {
    messages: {
      queryKey:
        "Use the generated get<Operation>QueryKey() from @frontend/api/endpoints/<tag>/<tag> instead of an array literal.",
      queryFn:
        "Do not override queryFn of a generated hook or query options. Add the operation to the OpenAPI document and run task api-gen.",
    },
    schema: [],
  },
  create(context) {
    /** @type {Set<string>} */
    const generated = new Set();
    return {
      ...generatedImports(generated),
      Property(node) {
        const key = keyOf(node);
        if (key === "queryKey" && typeWithoutAssertion(node.value) === "ArrayExpression") {
          context.report({ node, messageId: "queryKey" });
        } else if (key === "queryFn" && isInGeneratedCall(node, generated)) {
          context.report({ node, messageId: "queryFn" });
        }
      },
    };
  },
};

const mutationCallbacks = new Set(["onSuccess", "onError", "onSettled"]);

export const noMutationCallbacksInOptions = {
  meta: {
    messages: {
      callback:
        "Pass {{name}} to mutate(variables, { {{name}} }) instead of the mutation option of the generated hook (docs/frontend/routing-and-state.md).",
    },
    schema: [],
  },
  create(context) {
    /** @type {Set<string>} */
    const generated = new Set();
    return {
      ...generatedImports(generated),
      Property(node) {
        const name = String(keyOf(node));
        const option = node.parent.parent;
        if (
          mutationCallbacks.has(name) &&
          option?.type === "Property" &&
          keyOf(option) === "mutation" &&
          isInGeneratedCall(node, generated)
        ) {
          context.report({ node, messageId: "callback", data: { name } });
        }
      },
    };
  },
};

const functionTypes = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
]);

export const hookReturnsObject = {
  meta: {
    messages: {
      object:
        "Return an object literal from {{name}}: return { order, handleConfirm } (docs/frontend/file-roles/feature-hook.md). Do not return a generated hook result or a tuple.",
    },
    schema: [],
  },
  create(context) {
    return {
      ReturnStatement(node) {
        let owner = node.parent;
        while (owner !== undefined && owner !== null && !functionTypes.has(String(owner.type))) {
          owner = owner.parent;
        }
        const name = String(owner?.id?.name);
        if (
          owner?.type === "FunctionDeclaration" &&
          owner.parent?.type === "ExportNamedDeclaration" &&
          hookName.test(name) &&
          node.argument?.type !== "ObjectExpression"
        ) {
          context.report({ node, messageId: "object", data: { name } });
        }
      },
    };
  },
};

const booleanName = /^(?:is|has|can|should)[A-Z]/u;
const optionalBooleanTypes = new Set(["TSBooleanKeyword", "TSUndefinedKeyword", "TSNullKeyword"]);

/** @returns {boolean} */
function isBooleanType(type) {
  if (type?.type === "TSBooleanKeyword") {
    return true;
  }
  return (
    type?.type === "TSUnionType" &&
    type.types.some((member) => member.type === "TSBooleanKeyword") === true &&
    type.types.every((member) => optionalBooleanTypes.has(String(member.type))) === true
  );
}

export const booleanPropName = {
  meta: {
    messages: {
      name: "Name the boolean prop {{name}} with is, has, can or should (isPending, hasError) (docs/frontend/component-design.md).",
    },
    schema: [],
  },
  create(context) {
    function checkMembers(members) {
      for (const member of members) {
        const name = nameOf(member.key);
        if (
          member.type === "TSPropertySignature" &&
          isBooleanType(member.typeAnnotation?.typeAnnotation) &&
          !booleanName.test(name)
        ) {
          context.report({ node: member.key, messageId: "name", data: { name } });
        }
      }
    }
    function checkType(type) {
      if (type?.type === "TSTypeLiteral") {
        checkMembers(type.members);
      } else if (type?.type === "TSIntersectionType") {
        for (const member of type.types) {
          checkType(member);
        }
      }
    }
    function checkComponent(node) {
      if (isComponent(node)) {
        checkType(node.params[0]?.typeAnnotation?.typeAnnotation);
      }
    }
    return {
      TSInterfaceDeclaration(node) {
        if (String(node.id.name).endsWith("Props")) {
          checkMembers(node.body.body);
        }
      },
      TSTypeAliasDeclaration(node) {
        if (String(node.id.name).endsWith("Props")) {
          checkType(node.typeAnnotation);
        }
      },
      FunctionDeclaration: checkComponent,
      FunctionExpression: checkComponent,
    };
  },
};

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

export const inlinePropsType = {
  meta: {
    messages: {
      inline:
        "Write the props type inline: function {{name}}({ a }: { a: string }) (docs/frontend/file-roles/feature-component.md). Remove the named type {{type}}.",
    },
    schema: [],
  },
  create(context) {
    const localTypes = new Set();
    /** @type {{ node: unknown, name: string, type: string }[]} */
    const references = [];
    function collect(type, name) {
      if (type?.type === "TSTypeReference" && type.typeName.type === "Identifier") {
        references.push({ node: type, name, type: String(type.typeName.name) });
      } else if (type?.type === "TSIntersectionType") {
        for (const member of type.types) {
          collect(member, name);
        }
      }
    }
    function checkComponent(node) {
      if (isComponent(node)) {
        collect(node.params[0]?.typeAnnotation?.typeAnnotation, String(node.id.name));
      }
    }
    return {
      TSInterfaceDeclaration(node) {
        localTypes.add(node.id.name);
      },
      TSTypeAliasDeclaration(node) {
        localTypes.add(node.id.name);
      },
      FunctionDeclaration: checkComponent,
      FunctionExpression: checkComponent,
      "Program:exit"() {
        for (const { node, name, type } of references.filter((found) =>
          localTypes.has(found.type),
        )) {
          context.report({ node, messageId: "inline", data: { name, type } });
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
    "no-props-parameter": noPropsParameter,
    "no-handwritten-query-key": noHandwrittenQueryKey,
    "no-mutation-callbacks-in-options": noMutationCallbacksInOptions,
    "hook-returns-object": hookReturnsObject,
    "boolean-prop-name": booleanPropName,
    "no-test-id": noTestId,
    "inline-props-type": inlinePropsType,
  },
};

export default reactRules;
