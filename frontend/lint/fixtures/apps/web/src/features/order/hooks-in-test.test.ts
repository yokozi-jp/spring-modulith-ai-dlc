import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

let count = 0;
count += 1;

describe("hook で準備する", () => {
  beforeEach(() => {
    count = 1;
  });

  afterEach(() => {
    count = 0;
  });

  it("準備した値を読む", () => {
    expect(count).toBe(1);
  });
});
