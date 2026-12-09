import type { CurrentUserResponse, MembershipResponse } from "@frontend/api/models";
import { HttpResponse } from "msw";
import type { JsonBodyType } from "msw";

// テナントの画面のテストが共有する固定の値（生成された MSW handler に渡す）。
export const tradingTenant: MembershipResponse = {
  tenantId: "44444444-4444-4444-8444-444444444444",
  tenantName: "サンプル商事",
};
export const goodsTenant: MembershipResponse = {
  tenantId: "55555555-5555-4555-8555-555555555555",
  tenantName: "サンプル物産",
};

// ログインした利用者。テストと story の既定で、画面の下部に出す。
export const signedInUser: CurrentUserResponse = {
  userId: "66666666-6666-4666-8666-666666666666",
  name: "山田 太郎",
  email: "yamada@example.test",
};

/** テナントを選ぶ前に業務の API を呼んだときの、backend と同じ 403 の応答。 */
export const tenantNotSelected = (): HttpResponse<JsonBodyType> =>
  HttpResponse.json(
    { type: "/problems/tenant-not-selected", title: "テナントが選ばれていません", status: 403 },
    { status: 403, headers: { "Content-Type": "application/problem+json" } },
  );
