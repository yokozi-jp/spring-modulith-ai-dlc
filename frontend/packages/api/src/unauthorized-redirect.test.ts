import { describe, expect, it, vi } from "vite-plus/test";
import type { Mock } from "vite-plus/test";

import type { ApiProblemError } from "./api-error";
import type { createUnauthorizedRedirect } from "./unauthorized-redirect";

type Redirect = ReturnType<typeof createUnauthorizedRedirect>;

const loginPath = "/oauth2/authorization/web";

// fallback の memory の値はモジュールの変数なので、テストごとに読み直した module から作る。
const prepareRedirect = async (
  page: EventTarget = new EventTarget(),
): Promise<{
  ApiProblemError: typeof ApiProblemError;
  redirect: Redirect;
  isLeavingOnUnauthorized: (error: unknown) => boolean;
  nextDocument: () => Redirect;
  assign: Mock<(url: string) => void>;
  reload: Mock<() => void>;
}> => {
  const assign = vi.fn<(url: string) => void>();
  const reload = vi.fn<() => void>();
  vi.stubGlobal("location", {
    assign,
    reload,
    href: "http://localhost/",
    origin: "http://localhost",
  });
  const items = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
  vi.resetModules();
  const { ApiProblemError: problemError } = await import("./api-error");
  const { createUnauthorizedRedirect, isLeavingOnUnauthorized } =
    await import("./unauthorized-redirect");
  return {
    ApiProblemError: problemError,
    redirect: createUnauthorizedRedirect(page),
    nextDocument: () => createUnauthorizedRedirect(new EventTarget()),
    isLeavingOnUnauthorized,
    assign,
    reload,
  };
};

const failStorage = (): never => {
  throw new Error("storage is disabled");
};

const stubThrowingSessionStorage = (): void => {
  vi.stubGlobal("sessionStorage", {
    getItem: failStorage,
    setItem: failStorage,
    removeItem: failStorage,
  });
};

describe("createUnauthorizedRedirect", () => {
  it("401 でログインへ 1 回だけ遷移する", async () => {
    const { ApiProblemError, redirect, assign } = await prepareRedirect();
    const error = new ApiProblemError(401, undefined);

    redirect.onError(error);
    redirect.onError(error);

    expect(assign).toHaveBeenCalledExactlyOnceWith(loginPath);
  });

  it("遷移の前に、いまの path、query、hash を戻り先として保存する", async () => {
    const { ApiProblemError, redirect, assign } = await prepareRedirect();
    vi.stubGlobal("location", {
      assign,
      href: "http://localhost/orders/new?a=1#x",
      origin: "http://localhost",
      pathname: "/orders/new",
      search: "?a=1",
      hash: "#x",
    });

    redirect.onError(new ApiProblemError(401, undefined));

    const { takeReturnTo } = await import("./login-return-to");
    expect(takeReturnTo()).toBe("/orders/new?a=1#x");
  });

  it("30 秒以内の 2 回目の 401 は、保存した戻り先を書き換えない", async () => {
    const { ApiProblemError, redirect, assign } = await prepareRedirect();
    const error = new ApiProblemError(401, undefined);
    vi.stubGlobal("location", {
      assign,
      origin: "http://localhost",
      pathname: "/orders/1",
      search: "",
      hash: "",
    });
    redirect.onError(error);
    vi.stubGlobal("location", {
      assign,
      origin: "http://localhost",
      pathname: "/orders/2",
      search: "",
      hash: "",
    });

    redirect.onError(error);

    const { takeReturnTo } = await import("./login-return-to");
    expect(takeReturnTo()).toBe("/orders/1");
  });

  it("30 秒を過ぎた 401 では再び遷移する", async () => {
    const { ApiProblemError, redirect, nextDocument, assign } = await prepareRedirect();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-01-01T00:00:00Z"));
    const error = new ApiProblemError(401, undefined);

    redirect.onError(error);
    vi.setSystemTime(new Date("2025-01-01T00:00:29.999Z"));
    nextDocument().onError(error);
    vi.setSystemTime(new Date("2025-01-01T00:00:30Z"));
    nextDocument().onError(error);

    expect(assign).toHaveBeenCalledTimes(2);
  });

  it("401 以外と ApiProblemError 以外では遷移しない", async () => {
    const { ApiProblemError, redirect, assign } = await prepareRedirect();

    redirect.onError(new ApiProblemError(403, undefined));
    redirect.onError(new TypeError("Failed to fetch"));
    redirect.onError(Object.assign(new Error("x"), { status: 401 }));

    expect(assign).not.toHaveBeenCalled();
  });

  it("sessionStorage が例外を投げても遷移を 1 回に抑える", async () => {
    const { ApiProblemError, redirect, assign } = await prepareRedirect();
    stubThrowingSessionStorage();
    const error = new ApiProblemError(401, undefined);

    redirect.onError(error);
    redirect.onError(error);

    expect(assign).toHaveBeenCalledExactlyOnceWith(loginPath);
  });

  it("数値でない保存値は遷移していないとして扱う", async () => {
    const { ApiProblemError, redirect, assign } = await prepareRedirect();
    globalThis.sessionStorage.setItem("api.loginRedirectedAt", "not-a-number");

    redirect.onError(new ApiProblemError(401, undefined));

    expect(assign).toHaveBeenCalledExactlyOnceWith(loginPath);
  });

  describe("遷移が終わるまでの表示", () => {
    it("遷移を始めた 401 は、画面がエラーを出さないよう、遷移中として分かる", async () => {
      const { ApiProblemError, redirect, isLeavingOnUnauthorized } = await prepareRedirect();
      const error = new ApiProblemError(401, undefined);

      expect(isLeavingOnUnauthorized(error)).toBeFalsy();
      redirect.onError(error);

      expect(isLeavingOnUnauthorized(error)).toBeTruthy();
    });

    it("遷移を始めた文書の後続の 401 も、遷移を重ねず、遷移中として分かる", async () => {
      const { ApiProblemError, redirect, isLeavingOnUnauthorized, assign } =
        await prepareRedirect();

      redirect.onError(new ApiProblemError(401, undefined));
      const later = new ApiProblemError(401, undefined);
      redirect.onError(later);

      expect(isLeavingOnUnauthorized(later)).toBeTruthy();
      expect(redirect.isLeaving()).toBeTruthy();
      expect(assign).toHaveBeenCalledOnce();
    });

    it("前の文書が 30 秒以内にログインへ遷移していて遷移しない 401 は、遷移中として扱わず、エラーを出せるようにする", async () => {
      const { ApiProblemError, redirect, isLeavingOnUnauthorized, assign } =
        await prepareRedirect();
      globalThis.sessionStorage.setItem("api.loginRedirectedAt", String(Date.now()));
      const error = new ApiProblemError(401, undefined);

      redirect.onError(error);

      expect(isLeavingOnUnauthorized(error)).toBeFalsy();
      expect(redirect.isLeaving()).toBeFalsy();
      expect(assign).not.toHaveBeenCalled();
    });

    it("有効期限切れの画面へ移る 401 も、遷移中として分かる", async () => {
      const { ApiProblemError, redirect, isLeavingOnUnauthorized } = await prepareRedirect();
      const error = new ApiProblemError(401, undefined);
      redirect.onSuccess();

      redirect.onError(error);

      expect(isLeavingOnUnauthorized(error)).toBeTruthy();
    });

    it("401 以外のエラーは、遷移中として扱わない", async () => {
      const { ApiProblemError, redirect, isLeavingOnUnauthorized } = await prepareRedirect();
      const error = new ApiProblemError(403, undefined);

      redirect.onError(error);

      expect(isLeavingOnUnauthorized(error)).toBeFalsy();
      expect(isLeavingOnUnauthorized(new TypeError("Failed to fetch"))).toBeFalsy();
    });

    it("遷移を始めた文書が bfcache から戻ったら、遷移中の表示を残さず読み直す", async () => {
      const page = new EventTarget();
      const { ApiProblemError, redirect, reload } = await prepareRedirect(page);
      redirect.onError(new ApiProblemError(401, undefined));

      page.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));
      expect(reload).not.toHaveBeenCalled();
      page.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));

      expect(reload).toHaveBeenCalledOnce();
    });

    it("遷移を始めていない文書が bfcache から戻っても、読み直さない", async () => {
      const page = new EventTarget();
      const { reload } = await prepareRedirect(page);

      page.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));

      expect(reload).not.toHaveBeenCalled();
    });
  });

  describe("同じ文書で API が成功した後", () => {
    it("401 は、ログインではなく有効期限切れの画面へ移り、戻り先を保存する", async () => {
      const { ApiProblemError, redirect, assign } = await prepareRedirect();
      vi.stubGlobal("location", {
        assign,
        origin: "http://localhost",
        pathname: "/orders/new",
        search: "?a=1",
        hash: "",
      });
      redirect.onSuccess();

      redirect.onError(new ApiProblemError(401, undefined));

      expect(assign).toHaveBeenCalledExactlyOnceWith("/session-expired");
      const { takeReturnTo } = await import("./login-return-to");
      expect(takeReturnTo()).toBe("/orders/new?a=1");
    });

    it("401 は、前の文書が 30 秒以内にログインへ遷移していても有効期限切れの画面へ移る", async () => {
      const { ApiProblemError, redirect, nextDocument, assign } = await prepareRedirect();
      const error = new ApiProblemError(401, undefined);
      redirect.onError(error);
      const next = nextDocument();
      next.onSuccess();

      next.onError(error);

      expect(assign.mock.calls).toStrictEqual([[loginPath], ["/session-expired"]]);
    });

    it("有効期限切れの画面への遷移は、ログインへの遷移の時刻を記録しない", async () => {
      const { ApiProblemError, redirect, assign } = await prepareRedirect();
      redirect.onSuccess();

      redirect.onError(new ApiProblemError(401, undefined));

      expect(assign).toHaveBeenCalledExactlyOnceWith("/session-expired");
      expect(globalThis.sessionStorage.getItem("api.loginRedirectedAt")).toBeNull();
    });

    it("sessionStorage が例外を投げても、有効期限切れの画面へ移る", async () => {
      const { ApiProblemError, redirect, assign } = await prepareRedirect();
      stubThrowingSessionStorage();
      redirect.onSuccess();

      redirect.onError(new ApiProblemError(401, undefined));

      expect(assign).toHaveBeenCalledExactlyOnceWith("/session-expired");
    });
  });
});
