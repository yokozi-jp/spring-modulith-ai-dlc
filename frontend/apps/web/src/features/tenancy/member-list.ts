import type { ListTenantMembersParams } from "@frontend/api/models";
import { listTenantMembersQueryLimitDefault } from "@frontend/api/zod/tenancy/tenancy.zod";

/** loader と画面が同じ query key を作るよう、一覧の引数をここで組む。1 ページの件数は API の limit の既定値にする。 */
export const listTenantMembersParams = (page: number): ListTenantMembersParams => ({
  page,
  limit: listTenantMembersQueryLimitDefault,
});
