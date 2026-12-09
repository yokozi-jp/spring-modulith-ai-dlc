import {
  getListMembershipsMockHandler,
  getListTenantMembersMockHandler,
} from "@frontend/api/mocks/tenancy/tenancy.msw";
import { http } from "msw";
import type { RequestHandler } from "msw";

import { problemResponse } from "@/testing/problem-response";
import { goodsTenant, tradingTenant } from "@/testing/tenancy";

// story が API ごとに足す handler の組。
export const memberHandlers: RequestHandler[] = [
  getListTenantMembersMockHandler({
    items: [
      { userId: "u-admin", role: "ADMIN" },
      { userId: "u-member", role: "MEMBER" },
    ],
    lockNo: 1,
  }),
];

export const membershipHandlers: RequestHandler[] = [
  getListMembershipsMockHandler({ items: [tradingTenant, goodsTenant] }),
];

export const noMembershipHandlers: RequestHandler[] = [
  getListMembershipsMockHandler({ items: [] }),
];

/** メンバーの一覧が 500 で失敗し、RouteError が出る。 */
export const loadFailedHandlers: RequestHandler[] = [
  http.get("*/api/v1/current-tenant/members", () =>
    problemResponse(500, "サーバーでエラーが起きました"),
  ),
];
