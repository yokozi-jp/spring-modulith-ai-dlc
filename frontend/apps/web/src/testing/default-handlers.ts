import {
  getFindCurrentTenantMockHandler,
  getFindCurrentUserMockHandler,
  getListMembershipsMockHandler,
  getListTenantMembersMockHandler,
} from "@frontend/api/mocks/tenancy/tenancy.msw";
import type { RequestHandler } from "msw";

import { goodsTenant, signedInUser, tradingTenant } from "./tenancy";

// 業務の画面はテナントを選んだ後に出す。サイドバーは利用者と所属の一覧を読み、そのメニューはメンバーの管理へ移る。
export const defaultHandlers: RequestHandler[] = [
  getFindCurrentTenantMockHandler(tradingTenant),
  getFindCurrentUserMockHandler(signedInUser),
  getListMembershipsMockHandler({ items: [tradingTenant, goodsTenant] }),
  getListTenantMembersMockHandler({
    items: [
      { userId: "77777777-7777-4777-8777-777777777777", role: "ADMIN" },
      { userId: "88888888-8888-4888-8888-888888888888", role: "MEMBER" },
    ],
    lockNo: 1,
    totalItems: 2,
  }),
];
