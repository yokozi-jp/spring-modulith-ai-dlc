import { getListMembershipsMockHandler } from "@frontend/api/mocks/tenancy/tenancy.msw";
import { http } from "msw";
import type { RequestHandler } from "msw";

import { problemResponse } from "@/testing/problem-response";

export const noMembershipHandlers: RequestHandler[] = [
  getListMembershipsMockHandler({ items: [] }),
];

/** メンバーの一覧が 500 で失敗し、RouteError が出る。 */
export const loadFailedHandlers: RequestHandler[] = [
  http.get("*/api/v1/current-tenant/members", () =>
    problemResponse(500, "サーバーでエラーが起きました"),
  ),
];
