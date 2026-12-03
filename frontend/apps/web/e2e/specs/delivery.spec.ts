import { htmlHeaders } from "@frontend/delivery/headers";

import { idpOrigin, telemetryEnabled } from "../support/environment";
import { expect, test } from "../support/fixtures";

// 配信点（preview、CloudFront）が、配信の約束（@frontend/delivery、ADR-148）どおりに応答することを、実際の HTTP で確かめる。
test.use({ storageState: { cookies: [], origins: [] } });

// SPA が描画する画面のパス。バックエンドへ振り分けず、index.html を返す。
// /actuator、/v3/api-docs、/swagger-ui、/error は、公開の入口で振り分けないので、画面のパスと同じく index.html を返す（ADR-061）。
const indexHtmlPaths = [
  "/",
  "/orders/123",
  "/login-failed",
  "/session-expired",
  "/actuator/health/readiness",
  "/v3/api-docs",
  "/swagger-ui",
  "/error",
];

test("画面のパスと、公開の入口で振り分けないパスに、配信の約束のヘッダを付けて index.html を返す", async ({
  request,
}) => {
  const expected = htmlHeaders({ idpOrigin, telemetryEnabled });
  const responses = await Promise.all(
    indexHtmlPaths.map(async (pathname) => {
      const response = await request.get(pathname);
      return {
        pathname,
        status: response.status(),
        headers: response.headers(),
        body: await response.text(),
      };
    }),
  );

  for (const { pathname, status, headers, body } of responses) {
    expect(status, pathname).toBe(200);
    expect(headers["content-type"], pathname).toContain("text/html");
    expect(body, pathname).toContain('id="root"');
    expect(
      Object.fromEntries(Object.keys(expected).map((name) => [name, headers[name.toLowerCase()]])),
      pathname,
    ).toStrictEqual(expected);
    // テレメトリが無効のときは、報告の endpoint を知らせない。
    expect("reporting-endpoints" in headers, pathname).toBe(telemetryEnabled);
  }
});

// 拡張子の付いたパスはファイルの要求なので、無ければ 4xx のままにする。S3 は 403、preview は 404 を返す。
test("存在しないファイルの要求は、index.html に置き換えず 4xx を返す", async ({ request }) => {
  const responses = await Promise.all(
    ["/assets/missing.js", "/swagger-ui/index.html"].map(async (pathname) => {
      const response = await request.get(pathname);
      return {
        pathname,
        status: response.status(),
        type: response.headers()["content-type"] ?? "",
      };
    }),
  );

  for (const { pathname, status, type } of responses) {
    expect(status, pathname).toBeGreaterThanOrEqual(400);
    expect(status, pathname).toBeLessThan(500);
    expect(type, pathname).not.toContain("text/html");
  }
});

test("バックエンドのパスは index.html に置き換えず、バックエンドの応答を返す", async ({
  request,
}) => {
  // 未認証の /api/missing は 401 の Problem Details で、404 を index.html に置き換えない。
  const missing = await request.get("/api/missing");
  expect(missing.status()).toBe(401);
  expect(missing.headers()["content-type"]).toContain("application/problem+json");

  // 認可の開始は Keycloak へ 302 で移す。
  const authorization = await request.get("/oauth2/authorization/web", { maxRedirects: 0 });
  expect(authorization.status()).toBe(302);
  expect(authorization.headers().location).toContain("/protocol/openid-connect/auth");

  // /login/** の下の存在しないパスも、画面ではなくバックエンドへ振り分ける。
  const login = await request.get("/login/missing");
  expect(login.status()).toBeLessThan(500);
  expect(login.headers()["content-type"] ?? "").not.toContain("text/html");
});
