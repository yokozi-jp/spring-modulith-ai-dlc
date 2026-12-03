import { servesIndexHtml } from "@frontend/delivery/routes";

// CloudFront Function は自前のモジュールを import できないので、配信の約束の関数の本文を埋め込む（ADR-148）。
// servesIndexHtml は組み込みの API だけを使う関数で、viewer-request-functions.test.ts が、埋め込んだコードを単独で実行して確かめる。
export const indexHtmlFunctionCode =
  (): string => `const servesIndexHtml = ${servesIndexHtml.toString()};

function handler(event) {
  const request = event.request;
  if (servesIndexHtml(request.method, request.uri)) {
    request.uri = "/index.html";
  }
  return request;
}
`;

// POST では、origin request policy に関係なく Authorization がオリジンへ届く（CloudFront の仕様）。
// Collector は認証に使わないので、viewer request で資格情報を消す（ADR-068）。
export const stripCredentialsFunctionCode = (): string => `function handler(event) {
  const request = event.request;
  delete request.headers.authorization;
  request.cookies = {};
  return request;
}
`;
