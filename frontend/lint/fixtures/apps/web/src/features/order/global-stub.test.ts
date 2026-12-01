import { describe, expect, it, vi } from "vite-plus/test";

// 差し替えは each-test.ts が各テストの後に戻す。
describe("global を差し替えた注文", () => {
  it("global を差し替える", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const scrollTo = vi.spyOn(globalThis, "scrollTo").mockReturnValue();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
