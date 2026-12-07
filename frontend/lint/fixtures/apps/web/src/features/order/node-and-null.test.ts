import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

describe("契約のファイル", () => {
  it("Node の module で読んだ値を、null を返す偽物と比べる", () => {
    const storage = { getItem: (): string | null => null };

    expect(readFileSync("version.txt", "utf8")).not.toBe(storage.getItem());
  });
});
