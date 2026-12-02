import type { BrowserContext, Page } from "@playwright/test";

import {
  authFile,
  chooseSeededTenant,
  findCookie,
  idpOrigin,
  sessionCookieName,
  signInOnKeycloak,
  webOrigin,
} from "../support/environment";
import { expect, test as setup } from "../support/fixtures";

const sessionCookie = async (context: BrowserContext): Promise<string> => {
  const { value } = await findCookie(context, sessionCookieName);
  return value;
};

// 戻り先がテナントを選ぶ画面であることと、認証の前後で __Host-APP_SESSION の値が変わったことで、ログインの成立を確かめる。
const logIn = async (page: Page, context: BrowserContext): Promise<string> => {
  // storageState を持たない context で、認証の開始から始める。
  await page.goto("/oauth2/authorization/web");
  await expect(page).toHaveURL((url) => url.origin === idpOrigin);
  // 認証開始の時点で authorization request を保存する session が作られ、__Host-APP_SESSION が発行される。
  const sessionBeforeLogin = await sessionCookie(context);

  await signInOnKeycloak(page);

  // 認証の成立時に Spring Security が session ID を変える。
  await expect(page).toHaveURL(`${webOrigin}/tenants`);
  const sessionAfterLogin = await sessionCookie(context);
  expect(sessionAfterLogin).not.toBe(sessionBeforeLogin);
  return sessionAfterLogin;
};

setup(
  "Keycloak の画面から test-user でログインし、テナントを選んでトップページへ戻る",
  async ({ page, context }) => {
    const sessionAfterLogin = await logIn(page, context);

    await chooseSeededTenant(page);

    await expect(page.getByText("テナント：サンプル商事")).toBeVisible();
    const sessionAfterSelection = await sessionCookie(context);
    expect(sessionAfterSelection).not.toBe(sessionAfterLogin);
    await context.storageState({ path: authFile });
  },
);
