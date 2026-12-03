import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vite-plus/test";

import { indexHtmlFunctionCode, stripCredentialsFunctionCode } from "./viewer-request-functions.ts";

interface ViewerRequest {
  method?: string;
  uri?: string;
  headers: Record<string, { value: string }>;
}

type Handler = (event: { request: ViewerRequest }) => ViewerRequest;

// CloudFront Function の実行環境の代わりに、組み込みの API だけの空の context で、埋め込んだコードを単独で実行する。
const handlerOf = (code: string): Handler => runInNewContext(`${code}\nhandler`, {}) as Handler;

describe("indexHtmlFunctionCode", () => {
  const handler = handlerOf(indexHtmlFunctionCode);
  const uriAfter = (method: string, uri: string): string | undefined =>
    handler({ request: { method, uri, headers: {} } }).uri;

  // 境界の全体は配信の約束の routes.test.ts が確かめる。ここでは、埋め込んだコードが単独で動くことだけを確かめる。
  it.each([
    ["GET", "/orders/123", "/index.html"],
    ["GET", "/assets/index-abc.js", "/assets/index-abc.js"],
    ["POST", "/orders", "/orders"],
  ])("%s %s は %s になる", (method, uri, expected) => {
    expect(uriAfter(method, uri)).toBe(expected);
  });

  // CloudFront Functions のランタイム 2.0 は ES5.1 に一部の ES6 以降を足した範囲で、optional chaining、nullish coalescing、at() を持たない。
  it("ランタイム 2.0 が持たない構文を使わない", () => {
    expect(indexHtmlFunctionCode).not.toMatch(/\?\.|\?\?|\.at\(/u);
  });
});

describe("stripCredentialsFunctionCode", () => {
  it("Authorization を消し、ほかの header は残す", () => {
    const request = handlerOf(stripCredentialsFunctionCode)({
      request: {
        headers: { authorization: { value: "Bearer x" }, "content-type": { value: "text/plain" } },
      },
    });

    // vm の別の realm のオブジェクトなので、prototype を比べないよう JSON を介す。
    expect(JSON.parse(JSON.stringify(request))).toStrictEqual({
      headers: { "content-type": { value: "text/plain" } },
    });
  });
});
