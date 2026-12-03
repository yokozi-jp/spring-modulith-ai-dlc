import { htmlHeaders, strictTransportSecurity } from "@frontend/delivery/headers";
import type { HtmlHeaders } from "@frontend/delivery/headers";
import { Stack } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import { describe, expect, it } from "vite-plus/test";

import { responseHeadersPolicyPropsFor } from "./response-headers-policy.ts";

const idpOrigin = "https://idp.example";

interface PolicyConfig {
  SecurityHeadersConfig: {
    ContentSecurityPolicy: { ContentSecurityPolicy: string; Override: boolean };
    ContentTypeOptions: { Override: boolean };
    FrameOptions: { FrameOption: string; Override: boolean };
    ReferrerPolicy: { ReferrerPolicy: string; Override: boolean };
    StrictTransportSecurity: {
      AccessControlMaxAgeSec: number;
      IncludeSubdomains: boolean;
      Preload: boolean;
      Override: boolean;
    };
  };
  CustomHeadersConfig: { Items: { Header: string; Value: string; Override: boolean }[] };
}

const synthesize = (headers: HtmlHeaders): PolicyConfig => {
  const stack = new Stack();
  new cloudfront.ResponseHeadersPolicy(stack, "Policy", responseHeadersPolicyPropsFor(headers));
  const [policy] = Object.values(
    Template.fromStack(stack).findResources("AWS::CloudFront::ResponseHeadersPolicy"),
  );
  return policy?.Properties.ResponseHeadersPolicyConfig as PolicyConfig;
};

// CloudFront が返すヘッダの名前と値に読み戻す。セキュリティヘッダを custom header に置いた場合は、読み戻しに含めない。
const deliveredBy = (config: PolicyConfig): Record<string, string> => {
  const security = config.SecurityHeadersConfig;
  const { maxAgeSeconds, includeSubDomains, preload } = {
    maxAgeSeconds: security.StrictTransportSecurity.AccessControlMaxAgeSec,
    includeSubDomains: security.StrictTransportSecurity.IncludeSubdomains,
    preload: security.StrictTransportSecurity.Preload,
  };
  return {
    "Content-Security-Policy": security.ContentSecurityPolicy.ContentSecurityPolicy,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": security.FrameOptions.FrameOption,
    "Referrer-Policy": security.ReferrerPolicy.ReferrerPolicy,
    "Strict-Transport-Security": `max-age=${maxAgeSeconds}${includeSubDomains ? "; includeSubDomains" : ""}${preload ? "; preload" : ""}`,
    ...Object.fromEntries(
      config.CustomHeadersConfig.Items.map((item) => [item.Header, item.Value]),
    ),
  };
};

describe.each([true, false])(
  "responseHeadersPolicyPropsFor（テレメトリ %s）",
  (telemetryEnabled) => {
    const delivered = htmlHeaders({ idpOrigin, telemetryEnabled });
    const config = synthesize(delivered);

    it("配信の約束のヘッダと HSTS を、そのまま返す", () => {
      expect(deliveredBy(config)).toStrictEqual({
        ...delivered,
        "Strict-Transport-Security": `max-age=${strictTransportSecurity.maxAgeSeconds}`,
      });
    });

    it("すべてのヘッダで、オリジンの値を上書きする", () => {
      const security = Object.values(config.SecurityHeadersConfig).map((header) => header.Override);
      const custom = config.CustomHeadersConfig.Items.map((item) => item.Override);

      expect([...security, ...custom].every(Boolean)).toBe(true);
    });

    // CloudFront は、これらを custom header に置くと作成の時に拒む。
    it("security header を custom header に置かない", () => {
      const names = config.CustomHeadersConfig.Items.map((item) => item.Header);

      expect(names).not.toContain("Content-Security-Policy");
      expect(names).not.toContain("Referrer-Policy");
      expect(names).not.toContain("X-Content-Type-Options");
      expect(names).not.toContain("X-Frame-Options");
      expect(names).not.toContain("Strict-Transport-Security");
    });

    // Response Headers Policy の CSP の値の上限は、既定で 1,783 文字である。
    it("CSP の値が上限に収まる", () => {
      expect(delivered["Content-Security-Policy"].length).toBeLessThanOrEqual(1783);
    });
  },
);

// CloudFront の enum に無い値は、デプロイの時ではなく、synth の時に見つける。
describe("responseHeadersPolicyPropsFor の拒否", () => {
  const valid = htmlHeaders({ idpOrigin, telemetryEnabled: false });

  it.each([
    ["Referrer-Policy", "no-referrer, strict-origin-when-cross-origin"],
    ["X-Frame-Options", "ALLOW-FROM https://idp.example"],
    ["X-Content-Type-Options", "sniff"],
  ])("%s の値 %j を拒否する", (name, value) => {
    expect(() => responseHeadersPolicyPropsFor({ ...valid, [name]: value })).toThrow(value);
  });
});
