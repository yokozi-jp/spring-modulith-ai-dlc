import type { ZodObject } from "zod";

/** 検査に通らなかった key を捨てる。通らない値が既定値のない key のものなら、key がなくなっても検査は失敗する。 */
const withoutInvalidKeys = (schema: ZodObject, search: unknown): unknown => {
  const parsed = schema.safeParse(search);
  if (parsed.success || typeof search !== "object" || search === null) {
    return search;
  }
  const invalidKeys = new Set(parsed.error.issues.map(({ path }) => path[0]));
  return Object.fromEntries(Object.entries(search).filter(([key]) => !invalidKeys.has(key)));
};

/**
 * route の validateSearch に渡す schema を、検査に通らない値を既定値へ戻すものにする。
 * URL は手で書き換えられ、古い値も残るので、検査に通らない値でエラー画面を出さない（docs/frontend/url-design.md）。
 * 既定値のない key が通らないときは、schema の失敗のまま RouteError になる。
 * router が link の search の型を schema の型から読めるよう、zod の Standard Schema の型を残して validate だけを替える。
 */
export const withDefaultsOnInvalid = <Schema extends ZodObject>(
  schema: Schema,
): Pick<Schema, "~standard"> => ({
  "~standard": {
    ...schema["~standard"],
    validate: (search) => schema["~standard"].validate(withoutInvalidKeys(schema, search)),
  },
});
