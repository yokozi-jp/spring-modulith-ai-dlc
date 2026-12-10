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
const isInGeneratedCall = (property, names) => {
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
 * @param {Set<string>} names
 * @returns {boolean}
 */
const isGeneratedCall = (node, names) =>
  node?.type === "CallExpression" &&
  node.callee.type === "Identifier" &&
  names.has(String(node.callee.name));

/**
 * @param {Set<string>} mutates
 * @param {Set<string>} mutations
 * @returns {boolean}
 */
const isMutateCallee = (callee, mutates, mutations) =>
  callee.type === "Identifier"
    ? mutates.has(String(callee.name))
    : callee.type === "MemberExpression" &&
      callee.computed === false &&
      callee.object.type === "Identifier" &&
      mutations.has(String(callee.object.name)) &&
      callee.property.name === "mutate";

// ponytail: mutate を取り出した名前と、Hook の戻り値を入れた名前を、ファイルの中で名前だけで見分ける。
// 同じ名前の別の変数や、mutate を別の変数へ渡し直した呼び出しは見分けない。
// mutateAsync は対象にしない。呼び出し側が reject を自分で扱うので、通知の callback を渡す形が定まらない。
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
    const mutates = new Set();
    /** @type {Set<string>} */
    const mutations = new Set();
    return {
      ...generatedImports(generated),
      VariableDeclarator(node) {
        if (!isGeneratedCall(node.init, generated)) {
          return;
        }
        if (node.id.type === "Identifier") {
          mutations.add(String(node.id.name));
        } else if (node.id.type === "ObjectPattern") {
          for (const property of node.id.properties) {
            if (
              property.type === "Property" &&
              keyOf(property) === "mutate" &&
              property.value.type === "Identifier"
            ) {
              mutates.add(String(property.value.name));
            }
          }
        }
      },
      CallExpression(node) {
        if (isMutateCallee(node.callee, mutates, mutations) && node.arguments.length < 2) {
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
