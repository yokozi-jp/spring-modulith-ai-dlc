import { describe, expect, it } from "vite-plus/test";

import { htmlHeaders } from "./headers.ts";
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

  it("COOP と、clickjacking と MIME sniffing を止めるヘッダを付ける", () => {
    expect(htmlHeaders({ idpOrigin, telemetryEnabled: false })).toMatchObject({
      "Cross-Origin-Opener-Policy": "same-origin",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
    });
  });
});
