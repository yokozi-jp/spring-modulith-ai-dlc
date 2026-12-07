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

// 同じ規則をコメントで何度も止めるのは、ファイルの種類の方針が vite.config.ts に無いしるしである。
// 上限は frontend 全体で最も多い規則の数にし、余裕を持たせない。1 つ増えたら override へ移せるかを見て、移せなければこの数を上げる。
// ファイル全体を止める oxlint-disable も、止める行の数によらず 1 個と数える。
export const inlineDisableLimit = 5;

// ponytail: コメントを構文で取らず、文字列で探す。行頭、空白、{ の後の // と /* だけをコメントとみなすので、文字列の中の同じ形は数え、コードに空白なしで続けたコメントは数えない。数え違いが問題になったら、構文解析器のコメントで数える。
const comments = /(?<=^|[\s{])(?:\/\/(?<line>[^\n]*)|\/\*(?<block>[\s\S]*?)\*\/)/gu;

/**
 * @param {string} comment コメントの中身
 * @returns {string[]} コメントが止める規則。Oxlint はプラグインの名前を見ずに止めるので（eslint/no-bitwise と no-bitwise は同じ）、最後の / の後の名前にする
 */
const disabledRules = (comment) => {
  const directive = disableDirective.exec(comment);
  if (!directive) {
    return [];
  }
  const [rules = ""] = comment.slice(directive[0].length).split(/\s-{2,}/u);
  return rules
    .split(",")
    .map((rule) => rule.trim().split("/").at(-1) ?? "")
    .filter((rule) => rule !== "");
};

/**
 * @param {string[]} sources lint の対象のファイルの中身
 * @returns {string[]} コメントで止めた数が上限を超えた規則ごとの、数と直し方
 */
export const overusedDisables = (sources) => {
  /** @type {Map<string, number>} */
  const counts = new Map();
  const rules = sources.flatMap((source) =>
    [...source.matchAll(comments)].flatMap(({ groups }) =>
      disabledRules(groups?.line ?? groups?.block ?? ""),
    ),
  );
  for (const rule of rules) {
    counts.set(rule, (counts.get(rule) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, count]) => count > inlineDisableLimit)
    .map(
      ([rule, count]) =>
        `${rule} is disabled by comments ${count} times (limit ${inlineDisableLimit}). Move the ones that share a file kind and a reason into a scoped override in vite.config.ts; if none do, raise inlineDisableLimit in lint/disable-reason.js to ${count}.`,
    );
};
