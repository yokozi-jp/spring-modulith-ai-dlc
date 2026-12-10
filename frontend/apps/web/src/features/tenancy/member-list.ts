import type { ListTenantMembersParams } from "@frontend/api/models";

/** 所属の一覧の 1 ページの件数。 */
export const memberListLimit = 20;

/** loader と画面が同じ query key を作るよう、一覧の引数をここで組む。 */
export const listTenantMembersParams = (page: number): ListTenantMembersParams => ({
  page,
  limit: memberListLimit,
});
