// component の props の書き方の規則（docs/frontend/file-roles/feature-component.md）。
// component は、大文字で始まる名前の関数宣言と、その名前の変数に代入したアロー関数と関数式と、名前付きの関数式である。
// Oxlint の JS plugin API は alpha である。
import { functionNameOf, functionVisitor } from "./react-rules.js";

const componentName = /^[A-Z]/u;

/**
 * component の名前を返す。component でなければ undefined を返す。
 * @returns {string | undefined}
 */
const componentNameOf = (node) => {
  const name = functionNameOf(node)?.name;
  return name !== undefined && componentName.test(name) ? name : undefined;
};

/**
 * component の最初の引数の型注釈を返す。component でなければ undefined を返す。
 * @returns {unknown}
 */
const componentPropsType = (node) =>
  componentNameOf(node) === undefined ? undefined : node.params[0]?.typeAnnotation?.typeAnnotation;

/**
 * 交差型 A & (B & C) を [A, B, C] に開く。交差型でなければ [type] を返す。
 * @returns {unknown[]}
 */
const intersectionMembers = (type) => {
  if (type?.type !== "TSIntersectionType") {
    return [type];
  }
  /** @type {unknown[]} */
  const members = type.types;
  return members.flatMap((member) => intersectionMembers(member));
};

// 型注釈のない引数と、string などの keyword 型の引数は props ではないので見ない。
const propsTypes = new Set(["TSTypeReference", "TSTypeLiteral"]);

export const noPropsParameter = {
  meta: {
    messages: {
      props:
        "Destructure the props in the parameter list: const {{name}} = ({ a, b }: Props): ReactElement => ... (docs/frontend/file-roles/feature-component.md).",
    },
    schema: [],
  },
  create(context) {
    return functionVisitor((node) => {
      const [first] = node.params;
      if (
        first?.type === "Identifier" &&
        intersectionMembers(componentPropsType(node)).some((member) =>
          propsTypes.has(String(member?.type)),
        )
      ) {
        context.report({
          node: first,
          messageId: "props",
          data: { name: String(componentNameOf(node)) },
        });
      }
    });
  },
};

const booleanName = /^(?:is|has|can|should)[A-Z]/u;
const optionalBooleanTypes = new Set(["TSBooleanKeyword", "TSUndefinedKeyword", "TSNullKeyword"]);

/** @returns {boolean} */
const isBooleanType = (type) => {
  if (type?.type === "TSBooleanKeyword") {
    return true;
  }
  return (
    type?.type === "TSUnionType" &&
    type.types.some((member) => member.type === "TSBooleanKeyword") === true &&
    type.types.every((member) => optionalBooleanTypes.has(String(member.type))) === true
  );
};

export const booleanPropName = {
  meta: {
    messages: {
      name: "Name the boolean prop {{name}} with is, has, can or should (isPending, hasError) (docs/frontend/component-design.md).",
    },
    schema: [],
  },
  create(context) {
    const checkMembers = (members) => {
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
    };
    const checkType = (type) => {
      for (const member of intersectionMembers(type)) {
        if (member?.type === "TSTypeLiteral") {
          checkMembers(member.members);
        }
      }
    };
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
      ...functionVisitor((node) => {
        checkType(componentPropsType(node));
      }),
    };
  },
};

export const inlinePropsType = {
  meta: {
    messages: {
      inline:
        "Write the props type inline: const {{name}} = ({ a }: { a: string }): ReactElement => ... (docs/frontend/file-roles/feature-component.md). Remove the named type {{type}}.",
    },
    schema: [],
  },
  create(context) {
    const localTypes = new Set();
    /** @type {{ node: unknown, name: string, type: string }[]} */
    const references = [];
    return {
      TSInterfaceDeclaration(node) {
        localTypes.add(node.id.name);
      },
      TSTypeAliasDeclaration(node) {
        localTypes.add(node.id.name);
      },
      ...functionVisitor((node) => {
        for (const member of intersectionMembers(componentPropsType(node))) {
          if (member?.type === "TSTypeReference" && member.typeName.type === "Identifier") {
            references.push({
              node: member,
              name: String(componentNameOf(node)),
              type: String(member.typeName.name),
            });
          }
        }
      }),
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
