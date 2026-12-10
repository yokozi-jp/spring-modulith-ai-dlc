import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";

import { pageSearch } from "./page-search";

const search = pageSearch(z.int().min(1).default(1));

describe("一覧の page の search parameter", () => {
  it.each([
    [undefined, 1],
    [1, 1],
    [3, 3],
    [2_147_483_647, 2_147_483_647],
  ])("page が %s なら %s として読む", (page, expected) => {
    expect(search.parse({ page })).toStrictEqual({ page: expected });
  });

  it.each([0, -1, 1.5, "abc", null, "2", 2_147_483_648, 3_000_000_000])(
    "page が %s なら 1 ページ目として読む",
    (page) => {
      expect(search.parse({ page })).toStrictEqual({ page: 1 });
    },
  );

  it("page がなければ 1 ページ目として読む", () => {
    expect(search.parse({})).toStrictEqual({ page: 1 });
  });

  it("既定値は生成の schema の既定値に従う", () => {
    expect(pageSearch(z.int().min(1).default(5)).parse({ page: "abc" })).toStrictEqual({ page: 5 });
  });
});
