import type { APIRequestContext, BrowserContext, Locator, Page } from "@playwright/test";

import {
  findCookie,
  idpOrigin,
  logIn,
  sessionCookieName,
  signInAndChooseTenant,
  webOrigin,
} from "../support/environment";
import { expect, test } from "../support/fixtures";
import {
  expectAuthenticatedHome,
  expectLoggedOutPage,
  homeHeading,
  logOut,
  logoutMenuItem,
  openExpectingLogin,
  userMenuButton,
} from "../support/shared-screens";
import {
  collectTelemetry,
  exerciseSession,
  expectWireLimits,
  sessionId,
  waitForTelemetry,
} from "../support/telemetry";

// 共有の storageState のセッションを終わらせないよう、各テストは専用の context でログインする。
test.use({ storageState: { cookies: [], origins: [] } });

const endSessionEndpoint = `${idpOrigin}/realms/spring-modulith/protocol/openid-connect/logout?`;

const csrfInput = (page: Page): Locator =>
  // oxlint-disable-next-line playwright/no-raw-locators -- hidden input は role を持たないため、規約の例外として locator で取る。
  page.locator('input[name="_csrf"]');

// ログアウトの前の __Host-APP_SESSION を送り直すため、browser の Cookie を共有しない request で確かめる。
const replayedApiStatus = async (request: APIRequestContext, session: string): Promise<number> => {
  const response = await request.get("/api/missing", {
    headers: { Cookie: `${sessionCookieName}=${session}` },
  });
  return response.status();
};

const expectApplicationSessionEnded = async (
  context: BrowserContext,
  request: APIRequestContext,
  oldSession: string,
): Promise<void> => {
  // ログアウトの応答は __Host-APP_SESSION を消す。
  const cookies = await context.cookies();
  expect(cookies.map(({ name }) => name)).not.toContain(sessionCookieName);
  // ログアウト前の __Host-APP_SESSION を送り直しても、サーバ側のセッションが消えていれば 401 になる。
  expect(await replayedApiStatus(request, oldSession)).toBe(401);
};

// 改変したフォームで送ると 403 になり、ログアウトせずに認証済みのまま残ることを確かめる。
// 改変が送信に届いたことを呼び出し側で確かめられるよう、送った _csrf の値を返す。
const expectLogoutRejected = async (page: Page): Promise<string | null> => {
  const logoutResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === "/logout",
  );
  await logOut(page);
  const response = await logoutResponse;
  expect(response.status()).toBe(403);
  // /logout の CSRF 失敗も /api/** と同じ advice を通り、専用の type で返る（SecurityConfig、LogoutContractTest）。
  expect(await response.json()).toMatchObject({ type: "/problems/csrf-token-invalid" });
  const submittedToken = new URLSearchParams(response.request().postData() ?? "").get("_csrf");

  await page.goto("/");
  await expectAuthenticatedHome(page);
  return submittedToken;
};

// 再読み込みしても同じ session のまま、URL の query と fragment を送らないことを確かめる。
const reloadWithSecretUrl = async (page: Page): Promise<void> => {
  await page.goto("/?token=secret-query#secret-fragment");
  await expect(homeHeading(page)).toBeVisible();
};

// ログアウトの後の画面遷移が、前と違う session ID を持つことを確かめて返す。
const logOutToNewSession = async (
  page: Page,
  payloads: string[],
  oldSession: string,
): Promise<string> => {
  await logOut(page);
  await expectLoggedOutPage(page);
  await waitForTelemetry(payloads, '"toView":"/logged-out"');
  const newSession = sessionId(
    payloads.find((payload) => payload.includes('"toView":"/logged-out"')) ?? "",
  );
  expect(newSession).not.toBe(oldSession);
  return newSession;
};

// もう一度ログインし、その前に届いていた payload の数を返す。
const logInAgain = async (page: Page, payloads: string[]): Promise<number> => {
  const startIndex = payloads.length;
  await page.getByRole("link", { name: "もう一度ログイン" }).click();
  await signInAndChooseTenant(page);
  await expectAuthenticatedHome(page);
  return startIndex;
};

test("ログイン直後に、ほかの操作をせずにログアウトすると /logged-out へ移る", async ({ page }) => {
  await logIn(page);

  const endSession = page.waitForRequest((request) => request.url().startsWith(endSessionEndpoint));
  await logOut(page);
  const request = await endSession;

  expect(new URL(request.url()).searchParams.get("post_logout_redirect_uri")).toBe(
    `${webOrigin}/logged-out`,
  );
  await expectLoggedOutPage(page);
  await expect(page).toHaveTitle("デモアプリケーション");
});

test("例外、画面遷移、Web Vitals をログアウト前後の匿名 session で相関できる", async ({ page }) => {
  const payloads = await collectTelemetry(page);
  await logIn(page);
  await reloadWithSecretUrl(page);
  const oldSession = await exerciseSession(page, {
    payloads,
    error: "old-session-error",
    view: '"view_changed"',
    startIndex: 0,
  });

  const newSession = await logOutToNewSession(page, payloads, oldSession);
  const startIndex = await logInAgain(page, payloads);
  const reloginSession = await exerciseSession(page, {
    payloads,
    error: "new-session-error",
    view: '"toView":"/"',
    startIndex,
  });
  expect(reloginSession).toBe(newSession);
  expectWireLimits(payloads);
});

test("ログアウト後はアプリと SSO のセッションが終わり、もう一度ログインして戻れる", async ({
  page,
  context,
  request,
}) => {
  await logIn(page);
  const { value: oldSession } = await findCookie(context, sessionCookieName);
  // 再送の経路が Cookie を届けていることを、ログアウト前に同じ経路で示す。
  expect(await replayedApiStatus(request, oldSession)).toBe(404);
  await logOut(page);
  await expectLoggedOutPage(page);
  await expectApplicationSessionEnded(context, request, oldSession);

  // Keycloak の SSO セッションが終わっていれば、資格情報の入力を求められる。
  await page.getByRole("link", { name: "もう一度ログイン" }).click();
  await expect(page.getByLabel("Username or email")).toBeVisible();
  await signInAndChooseTenant(page);

  await expectAuthenticatedHome(page);
});

test("ログアウト後に / を開くと資格情報の入力を求められ、ログインすると / へ戻る", async ({
  page,
}) => {
  await logIn(page);
  await logOut(page);
  await expectLoggedOutPage(page);

  await openExpectingLogin(page, "/");
  // ログインの後の着地が /tenants であることが、/api/** の要求を保存しない（NullRequestCache）証拠になる。
  await signInAndChooseTenant(page);

  await expectAuthenticatedHome(page);
});

test("_csrf を削除して送るとログアウトを拒否する", async ({ page }) => {
  await logIn(page);
  await csrfInput(page).evaluate((input) => {
    input.remove();
  });

  expect(await expectLogoutRejected(page)).toBeNull();
});

// csrf.spa() はフォームの _csrf を XorCsrfTokenRequestAttributeHandler で URL-safe Base64 として復号する。
// マスクしない __Host-XSRF-TOKEN の値（36 文字の UUID）は 27 バイトになり、必要な 72 バイトと一致しないため token は null になる。
test("_csrf にマスクしない Cookie の値を入れて送るとログアウトを拒否する", async ({
  page,
  context,
}) => {
  await logIn(page);
  const csrfCookie = await findCookie(context, "__Host-XSRF-TOKEN");
  // __Host- の条件（ADR-066）。sameSite は Playwright が属性のない Cookie も "Lax" で埋めるため、下の Set-Cookie の文字列で確かめる。
  expect(csrfCookie).toMatchObject({ secure: true, path: "/", httpOnly: false });
  const token = csrfCookie.value;
  // ログアウトのフォームは送信の直前に _csrf を入れ直すので、hidden の欄ではなく送る本文を書き換える。
  await page.route(
    (url) => url.pathname === "/logout",
    (route) => route.continue({ postData: new URLSearchParams({ _csrf: token }).toString() }),
  );

  // token を送らなかったのではなく、マスクしない値を送って拒否されたことを確かめる。
  expect(await expectLogoutRejected(page)).toBe(token);
});

// task e2e は Faro を有効にしてビルドする（ADR-068）。fixtures の既定の 202 を page.route の 503 で上書きする。
test("/collect が 503 を返しても、ログインとログアウトのフォームを送信できる", async ({ page }) => {
  // 最初の goto の前に登録し、ログインの間に送られても 503 にする。
  await page.route("**/collect", (route) => route.fulfill({ status: 503 }));
  // 最初の view_changed の公開 wire payload で SDK の初期化完了を確かめる。
  const ready = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === "/collect" &&
      (request.postData() ?? "").includes('"view_changed"'),
  );
  await logIn(page);
  await expect(homeHeading(page)).toBeVisible();
  await ready;

  const collect = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === "/collect" &&
      (request.postData() ?? "").includes("e2e telemetry probe"),
  );
  // setTimeout の中で投げ、page.evaluate を失敗させずに window.onerror へ届ける。
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error("e2e telemetry probe");
    }, 0);
  });
  await collect;

  await logOut(page);
  await expectLoggedOutPage(page);
});

// ログインし、Tab だけで利用者の欄へ focus を移す。
// 広い画面では、サイドバー上部のテナントの切り替えと、メニューのリンクの次に、下部の利用者の欄が focus を受け取ることに依存する。
// 利用者（test-user）は 2 つのテナントに所属するので、テナントの欄は切り替えのボタンになる。
// サイドバーの利用者の欄より前に focus を受け取る要素を足したときは、Tab の回数を見直す。
const prepareUserMenuFocus = async (page: Page): Promise<void> => {
  await logIn(page);
  await expect(homeHeading(page)).toBeVisible();
  // 利用者の欄は、ログインした利用者を読んでから出る。
  await expect(userMenuButton(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
};

test("keyboard だけで、利用者のメニューを開き、Escape で閉じて利用者の欄へ focus を戻せる", async ({
  page,
}) => {
  await prepareUserMenuFocus(page);
  await expect(userMenuButton(page)).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(logoutMenuItem(page)).toBeFocused();
  await page.keyboard.press("Escape");

  await expect(logoutMenuItem(page)).toBeHidden();
  await expect(userMenuButton(page)).toBeFocused();
});

test("keyboard だけでログアウトできる", async ({ page }) => {
  await prepareUserMenuFocus(page);
  await expect(userMenuButton(page)).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(logoutMenuItem(page)).toBeFocused();
  await page.keyboard.press("Enter");

  await expectLoggedOutPage(page);
});
