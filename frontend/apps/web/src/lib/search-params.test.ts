import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";

import { withDefaultsOnInvalid } from "./search-params";

const schema = z.object({
  page: z.int().min(1).default(1),
  size: z.int().min(1).default(20),
  query: z.string().optional(),
  tenant: z.string(),
});
const { validate } = withDefaultsOnInvalid(schema)["~standard"];

describe("search parameter の検査", () => {
  it("検査に通る値はそのまま返す", () => {
    expect(validate({ page: 3, query: "a", tenant: "t" })).toStrictEqual({
      value: { page: 3, size: 20, query: "a", tenant: "t" },
    });
  });

  it.each([0, -1, 1.5, "abc", null])(
    "page が %s なら、page だけを既定値へ戻し、ほかの値は残す",
    (page) => {
      expect(validate({ page, size: 50, query: "a", tenant: "t" })).toStrictEqual({
        value: { page: 1, size: 50, query: "a", tenant: "t" },
      });
    },
  );

  it("通らない値が複数あれば、すべて既定値へ戻す", () => {
    expect(validate({ page: 0, size: "x", tenant: "t" })).toStrictEqual({
      value: { page: 1, size: 20, tenant: "t" },
    });
  });

  it.each([
    ["既定値のない key", { page: 2, tenant: 5 }],
    ["既定値のない任意の key", { query: 5, tenant: "t" }],
  ])("%s が通らなければ、失敗にする", (_name, search) => {
    expect(validate(search)).toHaveProperty("issues");
  });

  it("key を指さない検査の失敗は、既定値へ戻さず失敗にする", () => {
    const { validate: validateRefined } = withDefaultsOnInvalid(
      z.object({ page: z.int().default(1) }).refine(({ page }) => page < 10),
    )["~standard"];

    expect(validateRefined({ page: 10 })).toHaveProperty("issues");
  });
});
