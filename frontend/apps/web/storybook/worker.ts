import {
  getFindCurrentTenantMockHandler,
  getFindCurrentUserMockHandler,
} from "@frontend/api/mocks/tenancy/tenancy.msw";
import { setupWorker } from "msw/browser";

import { signedInUser, tradingTenant } from "@/testing/tenancy";

import { memberHandlers, membershipHandlers } from "./fixtures";

/**
 * 画面の story が backend の代わりに使う Service Worker。preview.tsx が起動する。
 * 業務の画面はテナントを選んだ後に出すため、選んだテナント、ログインした利用者、所属の一覧の API は既定で応える（src/testing/msw.ts と同じ）。
 * サイドバーのメニューを押して移る画面（メンバーの管理）の API も既定で応え、story の中で移っても失敗の画面にならないようにする。
 */
export const worker = setupWorker(
  getFindCurrentTenantMockHandler(tradingTenant),
  getFindCurrentUserMockHandler(signedInUser),
  ...membershipHandlers,
  ...memberHandlers,
);
