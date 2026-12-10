import { describe, expect, it } from "vite-plus/test";

import { listTenantMembersParams } from "./member-list";

describe("所属の一覧の引数", () => {
  it("page と、1 ページの件数の API の既定値 20 を組む", () => {
    expect(listTenantMembersParams(3)).toStrictEqual({ page: 3, limit: 20 });
  });
});
