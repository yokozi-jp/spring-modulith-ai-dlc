import { describe, expect, it } from "vite-plus/test";

import { servesIndexHtml } from "./routes.ts";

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
