/* @vitest-environment jsdom */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UserEvent } from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it } from "vite-plus/test";

import { i18n } from "@/i18n";
import { initTheme } from "@/lib/theme";

import { ThemeToggle } from "./theme-toggle";

const rootClasses = (): string[] => [...document.documentElement.classList];

/** 選択のない文書で切替を描画する。setup の matchMedia は、OS をライトとして答える。 */
const prepareToggle = async (): Promise<UserEvent> => {
  await i18n.changeLanguage("ja");
  initTheme();
  const user = userEvent.setup();
  render(
    <I18nextProvider i18n={i18n}>
      <ThemeToggle />
    </I18nextProvider>,
  );
  return user;
};

describe("配色の切替", () => {
  it("OS がライトのとき、押すとダークにして選択を保存し、ボタンの名前をライトへ戻す操作にする", async () => {
    const user = await prepareToggle();

    await user.click(screen.getByRole("button", { name: "ダークモードに切り替える" }));

    expect(rootClasses()).toStrictEqual(["dark"]);
    expect(screen.getByRole("button", { name: "ライトモードに切り替える" })).toBeVisible();

    // 次に開いた文書でも、OS の設定でなく選んだダークになる。
    initTheme();
    expect(rootClasses()).toStrictEqual(["dark"]);

    await user.click(screen.getByRole("button", { name: "ライトモードに切り替える" }));

    expect(rootClasses()).toStrictEqual(["light"]);
    expect(screen.getByRole("button", { name: "ダークモードに切り替える" })).toBeVisible();
  });
});
