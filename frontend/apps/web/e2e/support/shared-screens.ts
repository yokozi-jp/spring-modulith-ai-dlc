import type { Locator, Page } from "@playwright/test";

import { webOrigin } from "./environment.ts";
import { expect } from "./fixtures.ts";

// サイドバーの下部の利用者の欄。名前は docker/keycloak/realm.json の test-user の firstName と lastName である。
export const userMenuButton = (page: Page): Locator =>
  page.getByRole("button", { name: "Test User" });

export const logoutMenuItem = (page: Page): Locator =>
  page.getByRole("menuitem", { name: "ログアウト" });

// 利用者の欄を押してメニューを開く。狭い画面のサイドバーはシートで、開くまで描画されないので、先に開閉ボタンで開く。
export const openUserMenu = async (page: Page): Promise<void> => {
  const toggle = page.getByRole("button", { name: "メニューを開閉する" });
  if ((await toggle.getAttribute("aria-expanded")) === "false") {
    await toggle.click();
  }
  await userMenuButton(page).click();
};

export const logOut = async (page: Page): Promise<void> => {
  await openUserMenu(page);
  await logoutMenuItem(page).click();
};

export const homeHeading = (page: Page): Locator =>
  page.getByRole("main").getByRole("heading", { level: 1, name: "Spring Modulith AI DLC" });

export const notFoundHeading = (page: Page): Locator =>
  page.getByRole("heading", { level: 1, name: "ページが見つかりません" });

export const tenantsHeading = (page: Page): Locator =>
  page.getByRole("heading", { level: 1, name: "テナントを選んでください" });

export const membersForbiddenHeading = (page: Page): Locator =>
  page.getByRole("heading", { level: 1, name: "権限がありません" });

export const membersHeading = (page: Page): Locator =>
  page.getByRole("heading", { level: 1, name: "所属の管理" });

export const loginFailedHeading = (page: Page): Locator =>
  page.getByRole("heading", { level: 1, name: "ログインできませんでした" });

export const sessionExpiredHeading = (page: Page): Locator =>
  page.getByRole("heading", { level: 1, name: "ログインの有効期限が切れました" });

// ログアウトの画面の、Keycloak の入力へ進むリンク。
export const goToLoginLink = (page: Page): Locator =>
  page.getByRole("link", { name: "ログイン画面へ" });

// ログイン失敗とセッション切れの画面の、ログインし直すリンク。
export const loginAgainLink = (page: Page): Locator =>
  page.getByRole("link", { name: "ログインし直す" });

export const appearanceOf = (page: Page): Promise<{ scheme: string; background: string }> =>
  page.evaluate(() => ({
    scheme: getComputedStyle(document.documentElement).colorScheme,
    background: getComputedStyle(document.body).backgroundColor,
  }));

// 見出しは読み込み時の認証の結果にすぎない。今もセッションが有効なことは、/api/missing が 404（401 でない）で確かめる。
export const expectAuthenticatedHome = async (page: Page): Promise<void> => {
  await expect(page).toHaveURL(`${webOrigin}/`);
  await expect(homeHeading(page)).toBeVisible();
  const response = await page.request.get("/api/missing");
  expect(response.status()).toBe(404);
};

export const expectLoggedOutPage = async (page: Page): Promise<void> => {
  await expect(page).toHaveURL(`${webOrigin}/logged-out`);
  await expect(page.getByRole("heading", { level: 1, name: "ログアウトしました" })).toBeVisible();
};

// load を待つと、SPA が 401 を受けて始めるログインへの遷移と競合する。
export const openExpectingLogin = async (page: Page, path: string): Promise<void> => {
  await page.goto(path, { waitUntil: "commit" });
  await expect(page.getByLabel("Username or email")).toBeVisible();
};
