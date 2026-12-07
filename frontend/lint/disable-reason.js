const disableDirective = /^\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?(?=\s|$)/u;
const reason = /[^\S\n]-{2,}[^\S\n]+\S/u;

// ponytail: OxlintにもESLintにも（eslint-commentsのrequire-descriptionはoxlint-*を知らない）、無効化コメントの理由を求める組み込みの規則がない。組み込みができたら置き換える。
export const requireDisableReason = {
  meta: {
    messages: {
      missing:
        "Add the reason on the same line after the rule name, like `// oxlint-disable-next-line rule-name -- <reason>`.",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        /** @type {{ value: string }[]} */
        const comments = context.sourceCode.getAllComments();
        for (const comment of comments) {
          if (disableDirective.test(comment.value) && !reason.test(comment.value)) {
            context.report({ node: comment, messageId: "missing" });
          }
        }
      },
    };
  },
};

const disableReason = {
  meta: { name: "disable-reason" },
  rules: { "require-disable-reason": requireDisableReason },
};

export default disableReason;

// 同じ規則を行単位で何度も止めるのは、ファイルの種類の方針が vite.config.ts に無いしるしである。
// 上限は、整理した後に最も多い typescript/explicit-function-return-type（TanStack Form の form と zod の schema の推論）の数にする。
export const inlineDisableLimit = 7;

// ponytail: コメントを構文で取らず、行の文字列で探す。行頭か空白の後の形だけを数えるので、文字列の中で行頭に置いた同じ形は数え、コードに空白なしで続けたコメントは数えない。数え違いが問題になったら、構文解析器のコメントで数える。
const disabledRules =
  /(?:^|\s)(?:\/\/|\/\*)\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?[^\S\n]+(?<rules>[^\s-][^\n]*?)(?=[^\S\n]+-{2,}|\s*\*\/|$)/gmu;

/**
 * @param {string[]} sources lint の対象のファイルの中身
 * @returns {string[]} 行単位で止めた数が上限を超えた規則ごとの、数と直し方
 */
export const overusedDisables = (sources) => {
  /** @type {Map<string, number>} */
  const counts = new Map();
  const rules = sources.flatMap((source) =>
    [...source.matchAll(disabledRules)].flatMap((match) => match.groups?.rules.split(",") ?? []),
  );
  for (const rule of rules.map((name) => name.trim())) {
    counts.set(rule, (counts.get(rule) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, count]) => count > inlineDisableLimit)
    .map(
      ([rule, count]) =>
        `${rule} is disabled inline ${count} times (limit ${inlineDisableLimit}). Move this into a scoped override in vite.config.ts.`,
    );
};
