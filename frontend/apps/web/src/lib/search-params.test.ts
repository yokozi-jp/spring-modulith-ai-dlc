import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";

import { withDefaultsOnInvalid } from "./search-params";

const schema = z.object({
  page: z.int().min(1).default(1),
  query: z.string().default(""),
  tenant: z.string(),
});
const { validate } = withDefaultsOnInvalid(schema)["~standard"];

describe("search parameter の検査", () => {
  it("検査に通る値はそのまま返す", () => {
    expect(validate({ page: 3, query: "a", tenant: "t" })).toStrictEqual({
      value: { page: 3, query: "a", tenant: "t" },
    });
  });

  it.each([0, -1, 1.5, "abc", null])(
    "page が %s なら、page だけを既定値へ戻し、ほかの値は残す",
    (page) => {
      expect(validate({ page, query: "a", tenant: "t" })).toStrictEqual({
        value: { page: 1, query: "a", tenant: "t" },
      });
    },
  );

  it("既定値のない key が通らなければ、失敗にする", () => {
    expect(validate({ page: 2, tenant: 5 })).toHaveProperty("issues");
  });
});
