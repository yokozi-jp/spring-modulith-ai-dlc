import type { ListTenantMembersParams } from "@frontend/api/models";
import {
  ListTenantMembersQueryParams,
  listTenantMembersQueryLimitDefault,
  listTenantMembersQueryPageDefault,
} from "@frontend/api/zod/tenancy/tenancy.zod";
import { z } from "zod";

const INT32_MAX = 2 ** 31 - 1;

/**
 * route の search parameter の schema。
 * Orval は契約の `format: int32` を上限にしないので、生成の `page` に上限を足す。
 * API は int32 を超える `page` を 400 にし、契約に `maximum` を足すと oasdiff が破壊的変更と判定する。
 * 別の一覧のページングを足すときは、INT32_MAX を `lib/` へ移して共有する。
 */
export const listTenantMembersSearch = z.object({
  page: ListTenantMembersQueryParams.shape.page
    .unwrap()
    .max(INT32_MAX)
    .default(listTenantMembersQueryPageDefault),
});

/** loader と画面が同じ query key を作るよう、一覧の引数をここで組む。1 ページの件数は API の limit の既定値にする。 */
export const listTenantMembersParams = (page: number): ListTenantMembersParams => ({
  page,
  limit: listTenantMembersQueryLimitDefault,
});
