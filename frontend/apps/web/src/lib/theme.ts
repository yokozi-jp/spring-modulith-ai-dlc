type Theme = "light" | "dark";

const storageKey = "theme";
const darkQuery = "(prefers-color-scheme: dark)";

// oxlint-disable-next-line eslint/init-declarations -- 選ぶまでは undefined のままにする。
let choice: Theme | undefined;
const listeners = new Set<() => void>();

const readChoice = (): Theme | undefined => {
  try {
    const stored = globalThis.localStorage.getItem(storageKey);
    return stored === "light" || stored === "dark" ? stored : undefined;
  } catch {
    // Cookie を無効にした browser などでは storage が例外を投げるので、選択なしとして扱う。
    return undefined;
  }
};

const apply = (): void => {
  const dark = (choice ?? (globalThis.matchMedia(darkQuery).matches ? "dark" : "light")) === "dark";
  document.documentElement.classList.toggle("light", !dark);
  document.documentElement.classList.toggle("dark", dark);
  for (const listener of listeners) {
    listener();
  }
};

const followOtherTab = (event: StorageEvent): void => {
  if (event.key !== storageKey && event.key !== null) {
    return;
  }
  choice = readChoice();
  apply();
};

/** 最初の描画より前に呼ぶ。選択がない間は、OS の設定の変化と、別の tab の選択にも追従する。 */
export const initTheme = (): void => {
  choice = readChoice();
  apply();
  globalThis.matchMedia(darkQuery).addEventListener("change", apply);
  globalThis.addEventListener("storage", followOtherTab);
};

export const chooseTheme = (theme: Theme): void => {
  choice = theme;
  try {
    globalThis.localStorage.setItem(storageKey, theme);
  } catch {
    // 保存できない browser では、この文書の間だけ memory の選択で続ける。
  }
  apply();
};

/** useSyncExternalStore に渡す購読と今の配色。 */
export const subscribeTheme = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getTheme = (): Theme =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";
