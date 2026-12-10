// 生成の API client（@frontend/api/endpoints/）を迂回する書き方を禁じる規則（ADR-144）。
// ponytail: 生成の関数を @frontend/api/endpoints/ から import した名前で見分ける。
// 変数に入れてから渡した options と、生成の関数を包んだ自前の関数は見逃す。
// AST は型を持たないため、strict-boolean-expressions に合わせて String() で包み、true と比べる。
// Oxlint の JS plugin API は alpha である。

/** @param {Set<string>} names */
const generatedImports = (names) => ({
  ImportDeclaration(node) {
    if (String(node.source.value).startsWith("@frontend/api/endpoints/")) {
      for (const specifier of node.specifiers) {
        names.add(String(specifier.local.name));
      }
    }
  },
});

/**
 * @param {Set<string>} names
 * @returns {boolean}
 */
const isGeneratedCall = (node, names) =>
  node?.type === "CallExpression" &&
  node.callee.type === "Identifier" &&
  names.has(String(node.callee.name));

/**
 * @param {Set<string>} names
 * @returns {boolean}
 */
const isInGeneratedCall = (property, names) => {
  let current = property;
  while (current.parent?.type === "ObjectExpression" || current.parent?.type === "Property") {
    current = current.parent;
  }
  return (
    isGeneratedCall(current.parent, names) && current.parent.arguments.includes(current) === true
  );
};

/** @returns {string | undefined} */
const keyOf = (property) =>
  property.computed === true ? undefined : String(property.key?.name ?? property.key?.value);

/** @returns {string} */
const typeWithoutAssertion = (node) => {
  let current = node;
  while (current?.type === "TSAsExpression" || current?.type === "TSSatisfiesExpression") {
    current = current.expression;
  }
  return String(current?.type);
};

export const noHandwrittenQueryKey = {
  meta: {
    messages: {
      queryKey:
        "Use the generated get<Operation>QueryKey() from @frontend/api/endpoints/<tag>/<tag> instead of an array literal.",
    },
    schema: [],
  },
  create(context) {
    return {
      Property(node) {
        if (keyOf(node) === "queryKey" && typeWithoutAssertion(node.value) === "ArrayExpression") {
          context.report({ node, messageId: "queryKey" });
        }
      },
    };
  },
};

export const noQueryFnOverride = {
  meta: {
    messages: {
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
        if (keyOf(node) === "queryFn" && isInGeneratedCall(node, generated)) {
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

/**
 * @param {Set<string>} mutateNames
 * @param {Set<string>} hookResults
 * @returns {boolean}
 */
const isMutateCallee = (callee, mutateNames, hookResults) =>
  callee.type === "Identifier"
    ? mutateNames.has(String(callee.name))
    : callee.type === "MemberExpression" &&
      callee.computed === false &&
      callee.object.type === "Identifier" &&
      hookResults.has(String(callee.object.name)) &&
      callee.property.name === "mutate";

// ponytail: 第 2 引数の中身は見ない（{} も通る）。Hook の呼び出しより上に書いた関数の中の呼び出しは見逃す。
// useX().mutate(...)、型の assertion で包んだ Hook、namespace import した Hook も見逃す。
// 理由と範囲は docs/frontend/lint-config.md の generated-api/require-mutation-notice にある。
export const requireMutationNotice = {
  meta: {
    messages: {
      notice:
        "Pass the callbacks made by noticeCallbacks() from @/lib/notice as the second argument of mutate(variables, callbacks), or the failure is not shown (docs/frontend/routing-and-state.md).",
    },
    schema: [],
  },
  create(context) {
    /** @type {Set<string>} */
    const generated = new Set();
    /** @type {Set<string>} */
    const mutateNames = new Set();
    /** @type {Set<string>} */
    const hookResults = new Set();
    return {
      ...generatedImports(generated),
      VariableDeclarator(node) {
        if (!isGeneratedCall(node.init, generated)) {
          return;
        }
        if (node.id.type === "Identifier") {
          hookResults.add(String(node.id.name));
        } else if (node.id.type === "ObjectPattern") {
          for (const property of node.id.properties) {
            const local =
              property.value?.type === "AssignmentPattern" ? property.value.left : property.value;
            if (
              property.type === "Property" &&
              keyOf(property) === "mutate" &&
              local.type === "Identifier"
            ) {
              mutateNames.add(String(local.name));
            }
          }
        }
      },
      CallExpression(node) {
        if (isMutateCallee(node.callee, mutateNames, hookResults) && node.arguments.length < 2) {
          context.report({ node, messageId: "notice" });
        }
      },
    };
  },
};

const generatedApi = {
  meta: { name: "generated-api" },
  rules: {
    "no-handwritten-query-key": noHandwrittenQueryKey,
    "no-query-fn-override": noQueryFnOverride,
    "no-mutation-callbacks-in-options": noMutationCallbacksInOptions,
    "require-mutation-notice": requireMutationNotice,
  },
};

export default generatedApi;
