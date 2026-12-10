import type { ListTenantMembersParams } from "@frontend/api/models";
import {
  ListTenantMembersQueryParams,
  listTenantMembersQueryLimitDefault,
} from "@frontend/api/zod/tenancy/tenancy.zod";

const INT32_MAX = 2 ** 31 - 1;

/**
 * route の search parameter の schema。
 * Orval は契約の `format: int32` を上限にしないので、`page` の上限をここで足す。
 * API は int32 を超える `page` を 400 にし、契約に `maximum` を足すと oasdiff が破壊的変更と判定する。
 */
export const listTenantMembersSearch = ListTenantMembersQueryParams.pick({ page: true }).refine(
  ({ page }) => page <= INT32_MAX,
  { path: ["page"] },
);

/** loader と画面が同じ query key を作るよう、一覧の引数をここで組む。1 ページの件数は API の limit の既定値にする。 */
export const listTenantMembersParams = (page: number): ListTenantMembersParams => ({
  page,
  limit: listTenantMembersQueryLimitDefault,
});
