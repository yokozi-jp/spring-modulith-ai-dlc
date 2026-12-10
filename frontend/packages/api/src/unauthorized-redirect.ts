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

// location.assign は新しい文書が届くまで今の文書を描画し続けるので、その間にエラーの画面が出ないよう、遷移を始めたエラーを覚える。
const leavingErrors = new WeakSet<ApiProblemError>();

/** このエラーが、ログインか有効期限切れの画面への遷移を始めたものか。そうなら画面はエラーを出さず、遷移を待つ。 */
export const isLeavingForLogin = (error: unknown): boolean =>
  error instanceof ApiProblemError && leavingErrors.has(error);

const sessionExpiredPath = "/session-expired";

/**
 * QueryCache と MutationCache に渡す、401 の遷移の onSuccess と onError を作る。状態は QueryClient ごとに持つ。
 * 同じ文書で API が成功した後の 401 は、有効期限切れの画面へ移る。最初の 401 は、直前に遷移していなければログインへ移る。
 */
export const createUnauthorizedRedirect = (
  page: Pick<Window, "addEventListener"> = globalThis,
): {
  onSuccess: () => void;
  onError: (error: unknown) => void;
} => {
  let succeeded = false;
  let left = false;
  const leave = (error: ApiProblemError): void => {
    left = true;
    leavingErrors.add(error);
  };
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
      if (!succeeded) {
        if (redirectToLogin()) {
          leave(error);
        }
        return;
      }
      // 抑止を掛けない。同じ文書で 401 が続くと assign を重ねて呼ぶが、最後の遷移が残るだけで害はない。
      saveReturnTo();
      globalThis.location.assign(sessionExpiredPath);
      leave(error);
    },
  };
};
