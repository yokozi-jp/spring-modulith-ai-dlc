import { telemetryPaths } from "./routes.ts";

// SPA の HTML に配信点が付けるヘッダ（ADR-014、ADR-132）。開発サーバー、preview、CloudFront が同じ値を読む（ADR-148）。

export interface HtmlHeadersOptions {
  /** ログアウトのフォームが redirect する IdP の origin。CSP の form-action に足す。 */
  idpOrigin: string;
  /** ブラウザのテレメトリを有効にする環境か。有効のときだけ CSP 違反を報告させる（ADR-068）。 */
  telemetryEnabled: boolean;
}

const reportGroup = "csp-endpoint";

/** HTTPS の配信点だけが付ける HSTS。includeSubDomains と preload は、全 subdomain の HTTPS 化を確かめるまで付けない（ADR-014、ADR-132）。 */
export const strictTransportSecurity = {
  maxAgeSeconds: 31_536_000,
  includeSubDomains: false,
  preload: false,
} as const;

// scheme://host[:port] だけを許す。空白と ; と , を含む値は、CSP の別の directive や別のヘッダになりうる。呼び出し側は new URL(...).origin で作る。
const origin = /^https?:\/\/[^\s;,/]+$/u;

export interface HtmlHeaders {
  "Content-Security-Policy": string;
  "Referrer-Policy": string;
  "Permissions-Policy": string;
  "X-Content-Type-Options": string;
  "X-Frame-Options": string;
  "Cross-Origin-Opener-Policy": string;
  "Reporting-Endpoints"?: string;
}

export const htmlHeaders = ({ idpOrigin, telemetryEnabled }: HtmlHeadersOptions): HtmlHeaders => {
  if (!origin.test(idpOrigin)) {
    throw new TypeError(`idpOrigin must be an origin: ${idpOrigin}`);
  }
  return {
    "Content-Security-Policy": [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      `form-action 'self' ${idpOrigin}`,
      "script-src 'self'",
      "style-src 'self'",
      "style-src-elem 'self' 'unsafe-inline'",
      "style-src-attr 'none'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      ...(telemetryEnabled ? [`report-to ${reportGroup}`] : []),
    ].join("; "),
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    // ほかのオリジンのウィンドウと browsing context group を分ける（ADR-132）。
    "Cross-Origin-Opener-Policy": "same-origin",
    ...(telemetryEnabled
      ? { "Reporting-Endpoints": `${reportGroup}="${telemetryPaths.cspReport}"` }
      : {}),
  };
};
