import { z } from "zod";
import type { ZodCatch, ZodDefault, ZodInt, ZodObject } from "zod";

const int32Max = 2 ** 31 - 1;

/**
 * テーブル画面の一覧の route に渡す、`page` の search parameter の schema を作る。
 * 検査に通らない `page` は既定値（1 ページ目）として読む（docs/frontend/url-design.md）。
 * Orval は契約の `format: int32` を上限にしないので、生成の `page` に int32 の上限を足す。契約に `maximum` を足さない理由は docs/web-api/versioning.md にある。
 * `.catch` だけでは link の search が必須になるので、`.default` を先に付ける。
 *
 * @param generatedPage 一覧の query parameter の生成の schema の `page`（`ListXxxQueryParams.shape.page`）
 */
export const pageSearch = (
  generatedPage: ZodDefault<ZodInt>,
): ZodObject<{ page: ZodCatch<ZodDefault<ZodInt>> }> => {
  const { defaultValue } = generatedPage.def;
  const page = generatedPage.unwrap().max(int32Max).default(defaultValue);
  return z.object({
    // oxlint-disable-next-line promise/prefer-await-to-then -- zod の .catch は Promise ではない
    page: page.catch(defaultValue),
  });
};
