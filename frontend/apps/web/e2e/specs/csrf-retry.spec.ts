import { signInOnKeycloak } from "../support/environment";
import { expect, test } from "../support/fixtures";

// テナントは 1 つのセッションで 1 回だけ選べるので、共有の storageState（選んだ後）を使わずにログインする。
test.use({ storageState: { cookies: [], origins: [] } });

// apiFetch は CSRF の 403 を受けると、Cookie を読み直して 1 回だけ再送する（packages/api の api-fetch.ts）。
// ブラウザの Cookie と、403 の Set-Cookie が置く新しい Cookie を実サーバで通して、再送が成功することを確かめる。
test("CSRF の Cookie を失った状態でテナントを選ぶと、403 の後に 1 回だけ再送して選べる", async ({
  page,
  tenantsPage,
}) => {
  const statuses: number[] = [];
  page.on("response", (response) => {
    if (
      response.request().method() === "PUT" &&
      new URL(response.url()).pathname === "/api/v1/current-tenant"
    ) {
      statuses.push(response.status());
    }
  });
  await page.goto("/oauth2/authorization/web");
  await signInOnKeycloak(page);
  await expect(tenantsPage.heading).toBeVisible();
  // 画面を開いたあとに Cookie だけを失わせ、header なしの 1 通目が 403 になる状態にする。
  await page.context().clearCookies({ name: "__Host-XSRF-TOKEN" });

  await tenantsPage.tenantButton("サンプル商事").click();

  await expect(page).toHaveURL("/");
  expect(statuses).toStrictEqual([403, 204]);
});
