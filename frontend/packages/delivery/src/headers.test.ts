import { describe, expect, it } from "vite-plus/test";

import { htmlHeaders, strictTransportSecurityMaxAgeSeconds } from "./headers.ts";
import type { HtmlHeaders } from "./headers.ts";

const idpOrigin = "http://localhost:18181";

const directivesOf = (headers: HtmlHeaders): string[] =>
  headers["Content-Security-Policy"].split("; ");

describe("htmlHeaders", () => {
  it("IdP の origin を form-action に足し、script-src と connect-src を自オリジンだけにする", () => {
    const directives = directivesOf(htmlHeaders({ idpOrigin, telemetryEnabled: false }));

    expect(directives).toContain(`form-action 'self' ${idpOrigin}`);
    expect(directives).toContain("script-src 'self'");
    expect(directives).toContain("connect-src 'self'");
  });

  it("テレメトリが有効なときだけ、CSP の最後の directive と Reporting-Endpoints で報告させる", () => {
    const enabled = htmlHeaders({ idpOrigin, telemetryEnabled: true });
    const disabled = htmlHeaders({ idpOrigin, telemetryEnabled: false });

    expect(directivesOf(enabled).at(-1)).toBe("report-to csp-endpoint");
    expect(enabled["Reporting-Endpoints"]).toBe('csp-endpoint="/csp-report"');
    expect(directivesOf(disabled).join("; ")).not.toContain("report-to");
    expect(disabled).not.toHaveProperty("Reporting-Endpoints");
  });

  // idpOrigin は CSP の form-action に入る。別の directive を足せる値は、ヘッダにしない。
  it.each([
    "http://idp.example; script-src *",
    "http://idp.example script-src",
    "ftp://idp.example",
    "http://idp.example/realms/x",
    "null",
    "",
  ])("origin でない idpOrigin %j を拒否する", (invalid) => {
    expect(() => htmlHeaders({ idpOrigin: invalid, telemetryEnabled: false })).toThrow(
      "idpOrigin must be an origin",
    );
  });

  it.each([
    "http://localhost:8080",
    "https://idp.example",
    "http://127.0.0.1:8081",
    "http://[::1]:8080",
  ])("origin の idpOrigin %s を許可する", (valid) => {
    expect(() => htmlHeaders({ idpOrigin: valid, telemetryEnabled: false })).not.toThrow();
  });

  // ADR-014 は max-age を 1 年にし、includeSubDomains と preload は付けないと決めた。
  it("HSTS の max-age は 1 年である", () => {
    expect(strictTransportSecurityMaxAgeSeconds).toBe(365 * 24 * 60 * 60);
  });

  it("COOP と、clickjacking と MIME sniffing を止めるヘッダを付ける", () => {
    expect(htmlHeaders({ idpOrigin, telemetryEnabled: false })).toMatchObject({
      "Cross-Origin-Opener-Policy": "same-origin",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
    });
  });
});
