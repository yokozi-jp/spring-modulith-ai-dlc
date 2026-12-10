/* @vitest-environment jsdom */
import { describe, expect, it, vi } from "vite-plus/test";

import { chooseTheme, getTheme, initTheme, subscribeTheme } from "./theme";

const darkQuery = "(prefers-color-scheme: dark)";

const emulateOs = (dark: boolean): { changeTo: (dark: boolean) => void } => {
  const media = Object.assign(new EventTarget(), {
    matches: dark,
    media: darkQuery,
    onchange: null,
    addListener: vi.fn<MediaQueryList["addListener"]>(),
    removeListener: vi.fn<MediaQueryList["removeListener"]>(),
  });
  vi.stubGlobal("matchMedia", (query: string): MediaQueryList => {
    if (query !== darkQuery) {
      throw new Error(`予期しない media query: ${query}`);
    }
    return media;
  });
  return {
    changeTo: (next) => {
      media.matches = next;
      media.dispatchEvent(new Event("change"));
    },
  };
};

const rootClasses = (): string[] => [...document.documentElement.classList];

describe("配色", () => {
  it.each([
    { os: false, stored: "dark" },
    { os: true, stored: "light" },
  ])("保存した選択 $stored は、OS の設定より優先する", ({ os, stored }) => {
    globalThis.localStorage.setItem("theme", stored);
    emulateOs(os);

    initTheme();

    expect(rootClasses()).toStrictEqual([stored]);
  });

  it("選択がなければ OS の設定に従い、OS の設定が変わると追従する", () => {
    const os = emulateOs(false);

    initTheme();
    expect(rootClasses()).toStrictEqual(["light"]);

    os.changeTo(true);
    expect(rootClasses()).toStrictEqual(["dark"]);
  });

  it("選んだ値を保存し、その後に OS の設定が変わっても選んだ値を保つ", () => {
    const os = emulateOs(true);
    initTheme();

    chooseTheme("light");
    os.changeTo(false);
    os.changeTo(true);

    expect(rootClasses()).toStrictEqual(["light"]);
    expect(globalThis.localStorage.getItem("theme")).toBe("light");
  });

  it("別の tab が保存した選択に追従する", () => {
    emulateOs(false);
    initTheme();

    globalThis.localStorage.setItem("theme", "dark");
    globalThis.dispatchEvent(new StorageEvent("storage", { key: "theme", newValue: "dark" }));

    expect(rootClasses()).toStrictEqual(["dark"]);
  });

  it("別の key の変更では配色を読み直さず、購読者へ知らせない", () => {
    emulateOs(false);
    initTheme();
    const listener = vi.fn<() => void>();
    subscribeTheme(listener);

    globalThis.dispatchEvent(new StorageEvent("storage", { key: "other", newValue: "x" }));

    expect(listener).not.toHaveBeenCalled();
  });

  it("initTheme を重ねて呼んでも、storage の変更を 1 回だけ処理する", () => {
    emulateOs(false);
    initTheme();
    initTheme();
    const listener = vi.fn<() => void>();
    subscribeTheme(listener);

    globalThis.dispatchEvent(new StorageEvent("storage", { key: "theme", newValue: "dark" }));

    expect(listener).toHaveBeenCalledOnce();
  });

  it("配色が変わると購読者へ知らせる", () => {
    const os = emulateOs(false);
    initTheme();
    const listener = vi.fn<() => void>();
    const unsubscribe = subscribeTheme(listener);

    os.changeTo(true);
    expect(listener).toHaveBeenCalledOnce();
    expect(getTheme()).toBe("dark");

    unsubscribe();
    chooseTheme("light");
    expect(listener).toHaveBeenCalledOnce();
  });

  it("storage が例外を投げても、この文書の間は選んだ値を保つ", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    const os = emulateOs(true);

    initTheme();
    expect(rootClasses()).toStrictEqual(["dark"]);

    chooseTheme("light");
    os.changeTo(false);
    os.changeTo(true);
    expect(rootClasses()).toStrictEqual(["light"]);
  });

  it("light と dark 以外の保存値は選択なしとして扱い、OS の設定に従う", () => {
    globalThis.localStorage.setItem("theme", "blue");
    const os = emulateOs(true);

    initTheme();
    expect(rootClasses()).toStrictEqual(["dark"]);

    os.changeTo(false);
    expect(rootClasses()).toStrictEqual(["light"]);
  });
});
