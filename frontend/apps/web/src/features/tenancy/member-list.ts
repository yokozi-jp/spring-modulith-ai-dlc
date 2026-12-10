import type { ListTenantMembersParams } from "@frontend/api/models";
import {
  ListTenantMembersQueryParams,
  listTenantMembersQueryLimitDefault,
  listTenantMembersQueryPageDefault,
} from "@frontend/api/zod/tenancy/tenancy.zod";
import { z } from "zod";

const INT32_MAX = 2 ** 31 - 1;

/**
 * 生成の `page` に、契約の `format: int32` の上限を足す。
 * Orval は `format` を上限にせず、契約に `maximum` を足すと oasdiff が破壊的変更と判定する。
 * 別の一覧のページングを足すときは、INT32_MAX を `lib/` へ移して共有する。
 */
const pageSchema = ListTenantMembersQueryParams.shape.page
  .unwrap()
  .max(INT32_MAX)
  .default(listTenantMembersQueryPageDefault);

/**
 * route の search parameter の schema。
 * URL は手で書き換えられ、古い値も残るので、検査に通らない `page` は 1 ページ目として読む（docs/frontend/url-design.md）。
 * `.catch` だけでは link の search が必須になるので、`.default` を先に付ける。
 */
export const listTenantMembersSearch = z.object({
  // oxlint-disable-next-line promise/prefer-await-to-then, unicorn/prefer-top-level-await -- zod の .catch は Promise ではない
  page: pageSchema.catch(listTenantMembersQueryPageDefault),
});

/** loader と画面が同じ query key を作るよう、一覧の引数をここで組む。1 ページの件数は API の limit の既定値にする。 */
export const listTenantMembersParams = (page: number): ListTenantMembersParams => ({
  page,
  limit: listTenantMembersQueryLimitDefault,
});
