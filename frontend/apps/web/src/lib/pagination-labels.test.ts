import { describe, expect, it } from "vite-plus/test";

import { t } from "@/testing/catalog-i18n";

import { paginationLabels } from "./pagination-labels";

describe("ページ送りの文言", () => {
  it("catalog の文言を渡し、ページの位置を page と pageCount から作る", () => {
    const { pageStatus, ...names } = paginationLabels(t);

    expect(names).toStrictEqual({
      pagination: "ページ送り",
      firstPage: "最初のページ",
      previousPage: "前のページ",
      nextPage: "次のページ",
      lastPage: "最後のページ",
    });
    expect(pageStatus(2, 5)).toBe("2 / 5 ページ");
  });
});
