import { ZodDefault } from "zod";
import type { ZodObject } from "zod";

/** 既定値を持つ key のうち、検査に通らなかった key だけを捨てる。 */
const withoutInvalidDefaultedKeys = (
  schema: ZodObject,
  search: object,
  issues: readonly { path: readonly PropertyKey[] }[],
): object => {
  const invalidKeys = new Set(issues.map(({ path }) => path[0]).filter((key) => key !== undefined));
  return Object.fromEntries(
    Object.entries(search).filter(
      ([key]) => !(invalidKeys.has(key) && schema.shape[key] instanceof ZodDefault),
    ),
  );
};

/**
 * route の validateSearch に渡す schema を、検査に通らない値を既定値へ戻すものにする。
 * URL は手で書き換えられ、古い値も残るので、検査に通らない値でエラー画面を出さない（docs/frontend/url-design.md）。
 * 戻すのは、`.default()` を持つ key の値が、その key の検査で落ちたときだけである。
 * 既定値のない key、key を指さない検査（object 全体の refine など）、入れ子の値は戻さず、schema の失敗のまま RouteError になる。
 * router が link の search の型を schema の型から読めるよう、zod の Standard Schema の型を残して validate だけを替える。
 */
export const withDefaultsOnInvalid = <Schema extends ZodObject>(
  schema: Schema,
): Pick<Schema, "~standard"> => ({
  "~standard": {
    ...schema["~standard"],
    validate: (search) => {
      const parsed = schema.safeParse(search);
      if (parsed.success) {
        return { value: parsed.data };
      }
      if (typeof search !== "object" || search === null) {
        return schema["~standard"].validate(search);
      }
      return schema["~standard"].validate(
        withoutInvalidDefaultedKeys(schema, search, parsed.error.issues),
      );
    },
  },
});
