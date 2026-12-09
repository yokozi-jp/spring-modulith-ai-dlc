/* @vitest-environment jsdom */

import { maskedCsrfToken } from "@frontend/api/csrf";
import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { replaceTelemetryForTesting } from "@/lib/telemetry";
import { renderRoute } from "@/testing/render-route";

type Sink = NonNullable<Parameters<typeof replaceTelemetryForTesting>[0]>;

const cookieValue = "0b1e5c1a-4f0e-4c55-9d8e-2f1a3b4c5d6e";

const noop = (): void => {
  // native submit の画面遷移を止める。
};

// サイドバーの下部の利用者の欄を押してメニューを開き、ログアウトの項目と、それが送るフォームを返す。
const prepareLogoutMenu = async (): Promise<{
  user: UserEvent;
  logout: HTMLButtonElement;
  form: HTMLFormElement;
}> => {
  const { user } = await renderRoute("/", { locale: "en" });
  await user.click(await screen.findByRole("button", { name: /山田 太郎/u }));
  const logout = await screen.findByRole("menuitem", { name: "Log out" });
  if (!(logout instanceof HTMLButtonElement) || !logout.form) {
    throw new Error("Log out menu item does not submit a form");
  }
  return { user, logout, form: logout.form };
};

describe("サイドバーの利用者のメニューからのログアウト", () => {
  it("メニューのログアウトを押すと、テレメトリの session ID を切り替えてから、フォームを 1 回だけ送信する", async () => {
    const calls: string[] = [];
    const nativeSubmit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {
      calls.push("submit");
    });
    replaceTelemetryForTesting({
      api: {
        pushError: vi.fn<Sink["api"]["pushError"]>(),
        setSession: (session) => {
          calls.push(`set:${session?.id ?? ""}`);
        },
      },
      pause: () => {
        calls.push("pause");
      },
      unpause: () => {
        calls.push("unpause");
      },
    });
    const { user, logout, form } = await prepareLogoutMenu();

    await user.click(logout);
    form.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));

    await expect.poll(() => calls).toStrictEqual(["pause", "set:Abc2345678", "unpause", "submit"]);
    expect(nativeSubmit.mock.instances).toStrictEqual([form]);
  });

  it("テレメトリの session ID の切り替えが失敗しても、フォームを送信する", async () => {
    const nativeSubmit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(noop);
    const unpause = vi.fn<() => void>();
    replaceTelemetryForTesting({
      api: {
        pushError: vi.fn<Sink["api"]["pushError"]>(),
        setSession: () => {
          throw new Error("failed");
        },
      },
      unpause,
    });
    const { user, logout } = await prepareLogoutMenu();

    await user.click(logout);

    await expect.poll(() => nativeSubmit).toHaveBeenCalledOnce();
    expect(unpause).not.toHaveBeenCalled();
  });

  it.each([
    { persisted: true, reloads: 1 },
    { persisted: false, reloads: 0 },
  ])(
    "ログアウトを始めた画面で pageshow の persisted が $persisted なら、文書を $reloads 回読み直す",
    async ({ persisted, reloads }) => {
      const nativeSubmit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(noop);
      replaceTelemetryForTesting({ api: { pushError: vi.fn<Sink["api"]["pushError"]>() } });
      const { user, logout } = await prepareLogoutMenu();

      await user.click(logout);
      await expect.poll(() => nativeSubmit).toHaveBeenCalledOnce();
      const reload = vi.fn<() => void>();
      vi.stubGlobal("location", { reload });
      globalThis.dispatchEvent(new PageTransitionEvent("pageshow", { persisted }));

      expect(reload).toHaveBeenCalledTimes(reloads);
    },
  );

  it("ログアウトを始めていない画面が bfcache から戻っても、文書を読み直さない", async () => {
    replaceTelemetryForTesting({ api: { pushError: vi.fn<Sink["api"]["pushError"]>() } });
    await prepareLogoutMenu();
    const reload = vi.fn<() => void>();
    vi.stubGlobal("location", { reload });

    globalThis.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));

    expect(reload).not.toHaveBeenCalled();
  });

  it("テレメトリの session ID を切り替える間に別のタブのログインで __Host-XSRF-TOKEN が入れ替わっても、入れ替わった後の token をマスクして hidden の欄で /logout へ POST する", async () => {
    let cookie = "__Host-XSRF-TOKEN=token-from-first-login";
    vi.spyOn(document, "cookie", "get").mockImplementation(() => `XSRF-TOKEN=old; ${cookie}`);
    // 乱数を 0 に固定し、マスクの形を知らずに maskedCsrfToken の出力と比べる（形は csrf.test.ts で確かめる）。
    vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => array);
    const nativeSubmit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(noop);
    replaceTelemetryForTesting({
      api: {
        pushError: vi.fn<Sink["api"]["pushError"]>(),
        setSession: () => {
          cookie = `__Host-XSRF-TOKEN=${cookieValue}`;
        },
      },
    });
    const { user, logout, form } = await prepareLogoutMenu();

    await user.click(logout);

    await expect.poll(() => nativeSubmit).toHaveBeenCalledOnce();
    expect({
      method: form.getAttribute("method"),
      action: form.getAttribute("action"),
      csrf: form.elements.namedItem("_csrf"),
    }).toMatchObject({
      method: "post",
      action: "/logout",
      csrf: { type: "hidden", value: maskedCsrfToken() },
    });
  });
});
