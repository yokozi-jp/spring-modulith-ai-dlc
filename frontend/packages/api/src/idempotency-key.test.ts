import { describe, expect, it } from "vite-plus/test";

import { removeTenantMemberHeaderIdempotencyKeyRegExp } from "./generated/zod/tenancy/tenancy.zod";
import { idempotencyKeyHeaders } from "./idempotency-key";

describe("idempotencyKeyHeaders", () => {
  it("呼ぶたびに、契約の pattern（引用符で囲んだ UUID）に合う新しいキーを作る", () => {
    const first = idempotencyKeyHeaders()["Idempotency-Key"];
    const second = idempotencyKeyHeaders()["Idempotency-Key"];

    expect(first).toMatch(removeTenantMemberHeaderIdempotencyKeyRegExp);
    expect(second).toMatch(removeTenantMemberHeaderIdempotencyKeyRegExp);
    expect(second).not.toBe(first);
  });
});
