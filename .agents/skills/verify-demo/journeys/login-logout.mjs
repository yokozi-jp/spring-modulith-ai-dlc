// Keycloak の画面からのログイン、セッションの入れ替わり、ログアウト、もう一度ログインを確かめる。
// features/login-logout.md の `auth-login`、`auth-session`、`auth-logout`、`auth-login-again`。
export const login = false;

async function sessionCookie(context) {
  return (await context.cookies()).find(({ name }) => name === "__Host-APP_SESSION")?.value;
}

export default async function ({ page, context, expect, step, login: signIn, openSidebar, request, record, webOrigin, idpOrigin }) {
  await page.goto("/oauth2/authorization/web");
  await expect(page).toHaveURL((url) => url.origin === idpOrigin);
  await step("keycloak");
  const before = await sessionCookie(context);

  await signIn();
  await expect(page.getByRole("main").getByRole("heading", { level: 1, name: "Spring Modulith AI DLC" })).toBeVisible();
  const session = await sessionCookie(context);
  expect(session, "ログインの後の __Host-APP_SESSION").toBeDefined();
  expect(session, "ログインで __Host-APP_SESSION が入れ替わる").not.toBe(before);
  expect((await page.request.get("/api/missing")).status(), "認証済みの /api/missing").toBe(404);
  await step("home");

  // サイドバーの下部の利用者の欄（test-user の名前）を押し、開いたメニューのログアウトを押す。
  await openSidebar();
  await page.getByRole("button", { name: "Test User" }).click();
  await expect(page.getByRole("menuitem", { name: "ログアウト" })).toBeVisible();
  await step("user-menu");
  await page.getByRole("menuitem", { name: "ログアウト" }).click();
  await expect(page.getByRole("heading", { name: "ログアウトしました" })).toBeVisible();
  await step("logged-out");
  const fresh = await request.newContext({ baseURL: webOrigin });
  try {
    const replayed = await fresh.get("/api/missing", { headers: { Cookie: `__Host-APP_SESSION=${session}` } });
    record("replayedStatus", replayed.status());
    expect(replayed.status(), "ログアウトの前の __Host-APP_SESSION").toBe(401);
  } finally {
    await fresh.dispose();
  }

  await page.getByRole("link", { name: "もう一度ログイン" }).click();
  await expect(page).toHaveURL((url) => url.origin === idpOrigin);
  await expect(page.getByLabel("Username or email")).toBeVisible();
  await step("login-again");
}
