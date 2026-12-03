import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vite-plus/test";

import { indexHtmlFunctionCode, stripCredentialsFunctionCode } from "./viewer-request-functions.ts";

interface ViewerRequest {
  method?: string;
  uri?: string;
  headers: Record<string, { value: string }>;
  cookies?: Record<string, { value: string }>;
}

// CloudFront Function の実行環境の代わりに、組み込みの API だけの空の context で、埋め込んだコードを単独で実行する。
const handlerOf = (code: string): ((event: { request: ViewerRequest }) => ViewerRequest) =>
  runInNewContext(`${code}\nhandler`, {}) as (event: { request: ViewerRequest }) => ViewerRequest;

describe("indexHtmlFunctionCode", () => {
  const handler = handlerOf(indexHtmlFunctionCode());
  const uriAfter = (method: string, uri: string): string | undefined =>
    handler({ request: { method, uri, headers: {} } }).uri;

  it.each([
    ["GET", "/", "/index.html"],
    ["GET", "/orders/123", "/index.html"],
    ["GET", "/login-failed", "/index.html"],
    ["HEAD", "/orders", "/index.html"],
    ["GET", "/actuator/health/readiness", "/index.html"],
    ["GET", "/v3/api-docs", "/index.html"],
    ["GET", "/assets/index-abc.js", "/assets/index-abc.js"],
    ["GET", "/swagger-ui/index.html", "/swagger-ui/index.html"],
    ["POST", "/orders", "/orders"],
  ])("%s %s は %s になる", (method, uri, expected) => {
    expect(uriAfter(method, uri)).toBe(expected);
  });
});

describe("stripCredentialsFunctionCode", () => {
  it("Authorization と Cookie を消し、ほかの header は残す", () => {
    const handler = handlerOf(stripCredentialsFunctionCode());

    const request = handler({
      request: {
        headers: { authorization: { value: "Bearer x" }, "content-type": { value: "text/plain" } },
        cookies: { session: { value: "x" } },
      },
    });

    // vm の別の realm のオブジェクトなので、prototype を比べないよう JSON を介す。
    expect(JSON.parse(JSON.stringify(request))).toStrictEqual({
      headers: { "content-type": { value: "text/plain" } },
      cookies: {},
    });
  });
});
