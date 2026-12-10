// 配色を <html> の class（light か dark）で決め、利用者の選択を localStorage に保存する（docs/frontend/dark-mode.md）。
type Theme = "light" | "dark";

const storageKey = "theme";
const darkQuery = "(prefers-color-scheme: dark)";

// 利用者の選択。undefined の間は OS の設定に従う。storage が使えなくても、この文書の間はこの値で選択を保つ。
// oxlint-disable-next-line eslint/init-declarations -- 選ぶまでは undefined のままにする。
let choice: Theme | undefined;
let current: Theme = "light";
const listeners = new Set<() => void>();

const resolveTheme = (stored: Theme | undefined, prefersDark: boolean): Theme =>
  stored ?? (prefersDark ? "dark" : "light");

const readChoice = (): Theme | undefined => {
  try {
    const stored = globalThis.localStorage.getItem(storageKey);
    return stored === "light" || stored === "dark" ? stored : undefined;
  } catch {
    // Cookie を無効にした browser などでは storage が例外を投げるので、選択なしとして扱う。
    return undefined;
  }
};

const applyTheme = (theme: Theme): void => {
  current = theme;
  document.documentElement.classList.toggle("light", theme === "light");
  document.documentElement.classList.toggle("dark", theme === "dark");
  for (const listener of listeners) {
    listener();
  }
};

/** 最初の描画より前に呼ぶ。選択がない間は、OS の設定の変化にも追従する。 */
export const initTheme = (): void => {
  const media = globalThis.matchMedia(darkQuery);
  choice = readChoice();
  const follow = (): void => {
    applyTheme(resolveTheme(choice, media.matches));
  };
  follow();
  media.addEventListener("change", follow);
};

export const chooseTheme = (theme: Theme): void => {
  choice = theme;
  try {
    globalThis.localStorage.setItem(storageKey, theme);
  } catch {
    // 保存できない browser では、この文書の間だけ memory の選択で続ける。
  }
  applyTheme(theme);
};

/** useSyncExternalStore に渡す購読と今の配色。 */
export const subscribeTheme = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getTheme = (): Theme => current;
