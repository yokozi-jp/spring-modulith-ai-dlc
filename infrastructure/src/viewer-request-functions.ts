import { servesIndexHtml } from "@frontend/delivery/routes";

// CloudFront Function は自前のモジュールを import できないので、配信の約束の関数の本文を埋め込む（ADR-148）。
// servesIndexHtml は組み込みの API だけを使う関数で、viewer-request-functions.test.ts が、埋め込んだコードを単独で実行して確かめる。
// toString() は、この app を動かす道具が変換した後のコードを返す（Node の型の除去は、型を空白にする）。
// 構文を足す変換の道具へ変えるときは、このテストで確かめる。
export const indexHtmlFunctionCode = `const servesIndexHtml = ${servesIndexHtml.toString()};

function handler(event) {
  const request = event.request;
  if (servesIndexHtml(request.method, request.uri)) {
    request.uri = "/index.html";
  }
  return request;
}
`;

// POST では、origin request policy に関係なく Authorization がオリジンへ届く（CloudFront の仕様）。
// Collector は認証に使わないので、viewer request で消す（ADR-068）。Cookie は origin request policy が渡さない。
export const stripCredentialsFunctionCode = `function handler(event) {
  const request = event.request;
  delete request.headers.authorization;
  return request;
}
`;
