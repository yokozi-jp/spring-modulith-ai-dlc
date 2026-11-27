/* @vitest-environment jsdom */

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

  it("ログアウトを始めた画面が bfcache から戻ったら、文書を読み直して memory の業務データを捨てる", async () => {
    const user = userEvent.setup();
    const nativeSubmit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(noop);
    replaceTelemetryForTesting({ api: { pushError: vi.fn<Sink["api"]["pushError"]>() } });
    await renderLogoutForm();

    await user.click(screen.getByRole("button", { name: "Log out" }));
    await expect.poll(() => nativeSubmit).toHaveBeenCalledOnce();
    const reload = vi.fn<() => void>();
    vi.stubGlobal("location", { reload });
    globalThis.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));

    expect(reload).toHaveBeenCalledOnce();
  });

  it("ログアウトを始めていない画面が bfcache から戻っても、文書を読み直さない", async () => {
    replaceTelemetryForTesting({ api: { pushError: vi.fn<Sink["api"]["pushError"]>() } });
    await renderLogoutForm();
    const reload = vi.fn<() => void>();
    vi.stubGlobal("location", { reload });

    globalThis.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));

    expect(reload).not.toHaveBeenCalled();
  });

  it("ログアウトを始めた画面でも、bfcache から戻ったのでない表示では、文書を読み直さない", async () => {
    const user = userEvent.setup();
    const nativeSubmit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(noop);
    replaceTelemetryForTesting({ api: { pushError: vi.fn<Sink["api"]["pushError"]>() } });
    await renderLogoutForm();

    await user.click(screen.getByRole("button", { name: "Log out" }));
    await expect.poll(() => nativeSubmit).toHaveBeenCalledOnce();
    const reload = vi.fn<() => void>();
    vi.stubGlobal("location", { reload });
    globalThis.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));

    expect(reload).not.toHaveBeenCalled();
  });

  it("__Host-XSRF-TOKEN から作った CSRF の token を hidden の欄に入れ、/logout へ POST する", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue(
      `XSRF-TOKEN=old; __Host-XSRF-TOKEN=${cookieValue}`,
    );

    const form = await renderLogoutForm();

    expect(form.getAttribute("method")).toBe("post");
    expect(form.getAttribute("action")).toBe("/logout");
    const field = form.elements.namedItem("_csrf");
    if (!(field instanceof HTMLInputElement) || field.type !== "hidden") {
      throw new TypeError("hidden _csrf input not found");
    }
    // マスクした値は乱数と XOR の結果を並べるので、元の token の 2 倍の長さになる（戻せることは csrf.test.ts で確かめる）。
    expect(atob(field.value.replaceAll("-", "+").replaceAll("_", "/"))).toHaveLength(
      cookieValue.length * 2,
    );
  });
});
