import { ApiProblemError } from "./api-error";
import { saveReturnTo } from "./login-return-to";

/** バックエンドの OAuth2 のログインの入口。 */
export const loginPath = "/oauth2/authorization/web";
const redirectGuardMs = 30_000;
const redirectedAtKey = "api.loginRedirectedAt";

// ponytail: memory の値は再読み込みで消える。storage が使えない browser で遷移を繰り返すようになったら、URL の query で回数を渡す。
let redirectedAtFallback = Number.NaN;

const readRedirectedAt = (): number => {
  try {
    const stored = globalThis.sessionStorage.getItem(redirectedAtKey);
    // setItem だけが失敗した場合に備え、storage に値がなければ memory を見る。
    return stored === null ? redirectedAtFallback : Number(stored);
  } catch {
    return redirectedAtFallback;
  }
};

const writeRedirectedAt = (redirectedAt: number): void => {
  try {
    globalThis.sessionStorage.setItem(redirectedAtKey, String(redirectedAt));
  } catch {
    redirectedAtFallback = redirectedAt;
  }
};

/** 直前に遷移していなければ、戻り先を保存してログインへ遷移し、遷移を始めたかを返す。 */
const redirectToLogin = (): boolean => {
  const now = Date.now();
  const redirectedAt = readRedirectedAt();
  // 数値でない保存値（NaN や Infinity）は遷移していないとして扱う。
  if (Number.isFinite(redirectedAt) && now - redirectedAt < redirectGuardMs) {
    return false;
  }
  writeRedirectedAt(now);
  saveReturnTo();
  globalThis.location.assign(loginPath);
  return true;
};

// location.assign は新しい文書が届くまで今の文書を描画し続けるので、その間にエラーの画面が出ないよう、遷移を始めた文書の 401 を覚える。
// 遷移を始めるかは QueryClient ごとの状態が決め、RouteError が読めるよう、その 401 のエラーに結び付けて残す。
const leavingErrors = new WeakSet<ApiProblemError>();

/** このエラーが、遷移を始めた文書の 401（ログインか有効期限切れの画面へ移る間のもの）か。そうなら画面はエラーを出さず、遷移を待つ。 */
export const isLeavingOnUnauthorized = (error: unknown): boolean =>
  error instanceof ApiProblemError && leavingErrors.has(error);

const sessionExpiredPath = "/session-expired";

/** 戻り先を保存して有効期限切れの画面へ遷移する。 */
const goToSessionExpired = (): boolean => {
  saveReturnTo();
  globalThis.location.assign(sessionExpiredPath);
  return true;
};

/**
 * QueryCache と MutationCache に渡す、401 の遷移の onSuccess と onError を作る。状態は QueryClient ごとに持つ。
 * 同じ文書で API が成功した後の 401 は、有効期限切れの画面へ移る。最初の 401 は、直前に遷移していなければログインへ移る。
 * 文書が遷移を始めたら、その後の 401 は遷移を重ねず、遷移中のエラーとして覚える。isLeaving は、遷移を始めた文書かを返す。
 */
export const createUnauthorizedRedirect = (
  page: Pick<Window, "addEventListener">,
): {
  onSuccess: () => void;
  onError: (error: unknown) => void;
  isLeaving: () => boolean;
} => {
  let succeeded = false;
  let left = false;
  // 遷移を始めた文書が bfcache から戻ると、遷移中の表示のまま動かないので、読み直して 401 から判定し直す。
  page.addEventListener("pageshow", (event) => {
    if (event.persisted && left) {
      globalThis.location.reload();
    }
  });
  return {
    onSuccess: () => {
      succeeded = true;
    },
    onError: (error) => {
      if (!(error instanceof ApiProblemError) || error.status !== 401) {
        return;
      }
      if (!left) {
        left = succeeded ? goToSessionExpired() : redirectToLogin();
      }
      if (left) {
        leavingErrors.add(error);
      }
    },
    isLeaving: () => left,
  };
};
