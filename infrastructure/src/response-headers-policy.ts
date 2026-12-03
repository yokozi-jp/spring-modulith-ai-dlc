import { strictTransportSecurity } from "@frontend/delivery/headers";
import type { HtmlHeaders } from "@frontend/delivery/headers";
import { Duration } from "aws-cdk-lib";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";

// aws-cdk-lib は enum に無い値を検査せず、CloudFormation のデプロイで初めて失敗する。配信の約束の値を enum へ読み替える境界で検査する。
const enumValue = <T extends string>(name: string, values: Record<string, T>, value: string): T => {
  const found = Object.values(values).find((candidate) => candidate === value);
  if (found === undefined) {
    throw new Error(`${name} is not supported by CloudFront: ${value}`);
  }
  return found;
};

// CloudFront は、CSP などの security header を customHeadersBehavior に置くことを作成の時に拒む。securityHeadersBehavior に置く。
// 置き場の決まらないヘッダだけを custom header にする。
export const responseHeadersPolicyPropsFor = ({
  "Content-Security-Policy": contentSecurityPolicy,
  "Referrer-Policy": referrerPolicy,
  "X-Frame-Options": frameOption,
  "X-Content-Type-Options": contentTypeOptions,
  ...customHeaders
}: HtmlHeaders): cloudfront.ResponseHeadersPolicyProps => {
  if (contentTypeOptions !== "nosniff") {
    throw new Error(`X-Content-Type-Options must be nosniff: ${contentTypeOptions}`);
  }
  return {
    securityHeadersBehavior: {
      contentSecurityPolicy: { contentSecurityPolicy, override: true },
      contentTypeOptions: { override: true },
      frameOptions: {
        frameOption: enumValue("X-Frame-Options", cloudfront.HeadersFrameOption, frameOption),
        override: true,
      },
      referrerPolicy: {
        referrerPolicy: enumValue(
          "Referrer-Policy",
          cloudfront.HeadersReferrerPolicy,
          referrerPolicy,
        ),
        override: true,
      },
      strictTransportSecurity: {
        accessControlMaxAge: Duration.seconds(strictTransportSecurity.maxAgeSeconds),
        includeSubdomains: strictTransportSecurity.includeSubDomains,
        preload: strictTransportSecurity.preload,
        override: true,
      },
    },
    customHeadersBehavior: {
      // 任意の Reporting-Endpoints は、無いときはキーごと無い（undefined の値は入らない）。
      customHeaders: (Object.entries(customHeaders) as [string, string][]).map(
        ([header, value]) => ({
          header,
          value,
          override: true,
        }),
      ),
    },
  };
};
