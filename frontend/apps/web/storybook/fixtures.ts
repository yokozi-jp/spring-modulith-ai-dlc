import { getListTenantMembersMockHandler } from "@frontend/api/mocks/tenancy/tenancy.msw";
import type { RequestHandler } from "msw";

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
