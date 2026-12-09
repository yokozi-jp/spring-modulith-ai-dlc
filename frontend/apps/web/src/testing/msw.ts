import {
  getFindCurrentTenantMockHandler,
  getFindCurrentUserMockHandler,
} from "@frontend/api/mocks/tenancy/tenancy.msw";
import { setupServer } from "msw/node";

import { signedInUser, tradingTenant } from "./tenancy";

/**
 * 全テストが共有する MSW の server。起動と後片付けは each-test.ts が行い、handler はテストごとに server.use() で足す。
 * 業務の画面はテナントを選んだ後に出すため、選んだテナントの API は既定で応える。サイドバーが読むログインした利用者の API も既定で応える。
 */
export const server = setupServer(
  getFindCurrentTenantMockHandler(tradingTenant),
  getFindCurrentUserMockHandler(signedInUser),
);
