import { getFindCurrentTenantMockHandler } from "@frontend/api/mocks/tenancy/tenancy.msw";
import { setupWorker } from "msw/browser";

import { tradingTenant } from "@/testing/tenancy";

/**
 * 画面の story が backend の代わりに使う Service Worker。preview.tsx が起動する。
 * 業務の画面はテナントを選んだ後に出すため、選んだテナントの API だけは既定で応える（src/testing/msw.ts と同じ）。
 */
export const worker = setupWorker(getFindCurrentTenantMockHandler(tradingTenant));
