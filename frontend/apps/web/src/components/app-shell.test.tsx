/* @vitest-environment jsdom */

import { maskedCsrfToken } from "@frontend/api/csrf";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { replaceTelemetryForTesting } from "@/lib/telemetry";
import { renderRoute } from "@/testing/render-route";

type Sink = NonNullable<Parameters<typeof replaceTelemetryForTesting>[0]>;

const cookieValue = "0b1e5c1a-4f0e-4c55-9d8e-2f1a3b4c5d6e";

const noop = (): void => {
  // native submit の画面遷移を止める。
};

const renderLogoutForm = async (): Promise<HTMLFormElement> => {
  await renderRoute("/", { locale: "en" });
  const button = await screen.findByRole("button", { name: "Log out" });
  if (!(button instanceof HTMLButtonElement) || !button.form) {
    throw new Error("Log out button is not inside a form");
  }
  return button.form;
};

describe("アプリシェルのログアウトのフォーム", () => {
  afterEach(() => {
    replaceTelemetryForTesting();
  });

  it("ログアウトを押すと、テレメトリの session ID を切り替えてから、フォームを 1 回だけ送信する", async () => {
    const user = userEvent.setup();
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
    const form = await renderLogoutForm();

    await user.click(screen.getByRole("button", { name: "Log out" }));
    form.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));

    await expect.poll(() => calls).toStrictEqual(["pause", "set:Abc2345678", "unpause", "submit"]);
    expect(nativeSubmit.mock.instances).toStrictEqual([form]);
  });

  it("テレメトリの session ID の切り替えが失敗しても、フォームを送信する", async () => {
    const user = userEvent.setup();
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
    await renderLogoutForm();

    await user.click(screen.getByRole("button", { name: "Log out" }));

    await expect.poll(() => nativeSubmit).toHaveBeenCalledOnce();
    expect(unpause).not.toHaveBeenCalled();
  });

  it("bfcache から戻った画面では、もう一度ログアウトできる", async () => {
    const user = userEvent.setup();
    const nativeSubmit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(noop);
    replaceTelemetryForTesting({ api: { pushError: vi.fn<Sink["api"]["pushError"]>() } });
    await renderLogoutForm();
    const button = screen.getByRole("button", { name: "Log out" });

    await user.click(button);
    await expect.poll(() => nativeSubmit).toHaveBeenCalledOnce();
    globalThis.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    await user.click(button);

    await expect.poll(() => nativeSubmit).toHaveBeenCalledTimes(2);
  });

  it("bfcache から戻ったのでない表示では、ログアウトを押し直しても 2 回目を送信しない", async () => {
    const user = userEvent.setup();
    const nativeSubmit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(noop);
    replaceTelemetryForTesting({ api: { pushError: vi.fn<Sink["api"]["pushError"]>() } });
    await renderLogoutForm();
    const button = screen.getByRole("button", { name: "Log out" });

    await user.click(button);
    await expect.poll(() => nativeSubmit).toHaveBeenCalledOnce();
    globalThis.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
    await user.click(button);

    expect(nativeSubmit).toHaveBeenCalledOnce();
  });

  it("テレメトリの session ID を切り替える間に別のタブのログインで __Host-XSRF-TOKEN が入れ替わっても、入れ替わった後の token をマスクして hidden の欄で /logout へ POST する", async () => {
    const user = userEvent.setup();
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
    const form = await renderLogoutForm();

    await user.click(screen.getByRole("button", { name: "Log out" }));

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
