// component の props の書き方の規則（docs/frontend/file-roles/feature-component.md）。
// component は、大文字で始まる名前の関数宣言と関数式である。
// Oxlint の JS plugin API は alpha である。
const componentName = /^[A-Z]/u;

/**
 * component の最初の引数の型注釈を返す。component でなければ undefined を返す。
 * @returns {unknown}
 */
function componentPropsType(node) {
  return componentName.test(String(node.id?.name))
    ? node.params[0]?.typeAnnotation?.typeAnnotation
    : undefined;
}

/**
 * 交差型 A & (B & C) を [A, B, C] に開く。交差型でなければ [type] を返す。
 * @returns {unknown[]}
 */
function intersectionMembers(type) {
  if (type?.type !== "TSIntersectionType") {
    return [type];
  }
  /** @type {unknown[]} */
  const members = type.types;
  return members.flatMap((member) => intersectionMembers(member));
}

// 型注釈のない引数と、string などの keyword 型の引数は props ではないので見ない。
const propsTypes = new Set(["TSTypeReference", "TSTypeLiteral"]);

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
      const [first] = node.params;
      if (
        first?.type === "Identifier" &&
        intersectionMembers(componentPropsType(node)).some((member) =>
          propsTypes.has(String(member?.type)),
        )
      ) {
        context.report({ node: first, messageId: "props", data: { name: String(node.id.name) } });
      }
    }
    return { FunctionDeclaration: check, FunctionExpression: check };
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
        const name = String(member.key?.name ?? member.key?.value);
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
      for (const member of intersectionMembers(type)) {
        if (member?.type === "TSTypeLiteral") {
          checkMembers(member.members);
        }
      }
    }
    function checkComponent(node) {
      checkType(componentPropsType(node));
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
    function checkComponent(node) {
      for (const member of intersectionMembers(componentPropsType(node))) {
        if (member?.type === "TSTypeReference" && member.typeName.type === "Identifier") {
          references.push({
            node: member,
            name: String(node.id.name),
            type: String(member.typeName.name),
          });
        }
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

const componentProps = {
  meta: { name: "component-props" },
  rules: {
    "no-props-parameter": noPropsParameter,
    "boolean-prop-name": booleanPropName,
    "inline-props-type": inlinePropsType,
  },
};

export default componentProps;
