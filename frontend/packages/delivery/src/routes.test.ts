import { describe, expect, it } from "vite-plus/test";

import { backendPrefixes, backendProxyKey, servesIndexHtml, telemetryPaths } from "./routes.ts";

describe("backendProxyKey", () => {
  const backend = new RegExp(backendProxyKey, "u");

  it.each(backendPrefixes)("%s と、その下のパスに一致する", (prefix) => {
    expect(prefix).toMatch(backend);
    expect(`${prefix}/x/y`).toMatch(backend);
  });

  // path の segment の境界で一致させ、SPA の画面を奪わない（ADR-014）。
  it.each(["/login-failed", "/session-expired", "/logout-done", "/apiary", "/orders"])(
    "画面のパス %s には一致しない",
    (pathname) => {
      expect(pathname).not.toMatch(backend);
    },
  );

  // 公開の入口で振り分けない（ADR-061、ADR-148）。
  it.each(["/actuator/health/readiness", "/v3/api-docs", "/swagger-ui/index.html", "/error"])(
    "%s には一致しない",
    (pathname) => {
      expect(pathname).not.toMatch(backend);
    },
  );

  it.each(Object.values(telemetryPaths))("テレメトリの受け口 %s には一致しない", (pathname) => {
    expect(pathname).not.toMatch(backend);
  });
});

describe("servesIndexHtml", () => {
  it.each(["/", "/orders", "/orders/123", "/login-failed", "/actuator/health/readiness"])(
    "GET %s には index.html を返す",
    (pathname) => {
      expect(servesIndexHtml("GET", pathname)).toBe(true);
    },
  );

  it("HEAD にも index.html を返す", () => {
    expect(servesIndexHtml("HEAD", "/orders")).toBe(true);
  });

  // 拡張子の付いたパスはファイルの要求なので、無ければ 4xx のままにする。
  it.each(["/assets/missing.js", "/favicon.ico", "/swagger-ui/index.html", "/a.b/c.d"])(
    "GET %s には index.html を返さない",
    (pathname) => {
      expect(servesIndexHtml("GET", pathname)).toBeFalsy();
    },
  );

  it("途中の segment に . があっても、最後の segment に無ければ返す", () => {
    expect(servesIndexHtml("GET", "/v1.2/orders")).toBe(true);
  });

  it.each(["POST", "PUT", "DELETE", "OPTIONS"])("%s には index.html を返さない", (method) => {
    expect(servesIndexHtml(method, "/orders")).toBeFalsy();
  });
});
