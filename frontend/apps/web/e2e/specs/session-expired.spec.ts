import { chooseSeededTenant, logIn, sessionCookieName, webOrigin } from "../support/environment";
import { expect, test } from "../support/fixtures";
import { homeHeading, sessionExpiredHeading } from "../support/shared-screens";

test.use({ storageState: { cookies: [], origins: [] } });

// Cookie を外して 401 を起こす方法は docs/e2e/testing-strategy.md の「認証」にある。
test("API が成功した後に操作が 401 になると /session-expired で伝え、「もう一度ログイン」から操作していた画面へ戻る", async ({
  page,
}) => {
  await logIn(page);
  await expect(homeHeading(page)).toBeVisible();

  await page.context().clearCookies({ name: sessionCookieName });
  await page.getByRole("link", { name: "所属を管理する" }).click();

  await expect(page).toHaveURL(`${webOrigin}/session-expired`);
  await expect(sessionExpiredHeading(page)).toBeVisible();

  await page.getByRole("link", { name: "もう一度ログイン" }).click();
  await chooseSeededTenant(page);

  await expect(page).toHaveURL(`${webOrigin}/members`);
});
