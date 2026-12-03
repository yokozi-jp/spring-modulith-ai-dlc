import { htmlHeaders } from "@frontend/delivery/headers";
import { backendPrefixes, telemetryPaths } from "@frontend/delivery/routes";
import { App, Stack } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { Certificate } from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import { Vpc } from "aws-cdk-lib/aws-ec2";
import { ApplicationLoadBalancer } from "aws-cdk-lib/aws-elasticloadbalancingv2";
import { describe, expect, it } from "vite-plus/test";

import { DeliveryStack } from "./delivery-stack.ts";
import { indexHtmlFunctionCode, stripCredentialsFunctionCode } from "./viewer-request-functions.ts";

const idpOrigin = "https://idp.example";

/** CloudFormation の Ref か Fn::GetAtt。 */
type Reference = { Ref: string } | { "Fn::GetAtt": [string, string] };

interface Behavior {
  PathPattern?: string;
  TargetOriginId: string;
  CachePolicyId: string;
  AllowedMethods: string[];
  OriginRequestPolicyId?: Reference;
  ResponseHeadersPolicyId?: Reference;
  FunctionAssociations?: { EventType: string; FunctionARN: Reference }[];
}

interface Origin {
  Id: string;
  DomainName: unknown;
  S3OriginConfig?: unknown;
  VpcOriginConfig?: unknown;
  CustomOriginConfig?: { OriginProtocolPolicy: string };
}

interface Resource {
  Type: string;
  Properties: Record<string, unknown>;
}

const app = new App();
const network = new Stack(app, "Network", {
  env: { account: "123456789012", region: "us-east-1" },
});
const stack = new DeliveryStack(app, "Delivery", {
  env: { account: "123456789012", region: "us-east-1" },
  domainName: "app.example.com",
  certificate: Certificate.fromCertificateArn(
    network,
    "Certificate",
    "arn:aws:acm:us-east-1:123456789012:certificate/00000000-0000-0000-0000-000000000000",
  ),
  backendLoadBalancer: new ApplicationLoadBalancer(network, "Alb", {
    vpc: new Vpc(network, "Vpc"),
    internetFacing: false,
  }),
  collectorDomainName: "collector.example.com",
  idpOrigin,
  telemetryEnabled: true,
});
const template = Template.fromStack(stack);
const resources = template.toJSON().Resources as Record<string, Resource>;
const [distribution] = Object.values(template.findResources("AWS::CloudFront::Distribution"));
const config = distribution?.Properties.DistributionConfig as {
  DefaultCacheBehavior: Behavior;
  CacheBehaviors: Behavior[];
  Origins: Origin[];
};
const [defaultBehavior, ...otherBehaviors] = [
  config.DefaultCacheBehavior,
  ...config.CacheBehaviors,
] as [Behavior, ...Behavior[]];

// Ref と Fn::GetAtt の指す resource の Properties。
const propertiesOf = (reference: Reference | undefined): Record<string, unknown> => {
  const logicalId = reference && ("Ref" in reference ? reference.Ref : reference["Fn::GetAtt"][0]);
  const resource = logicalId === undefined ? undefined : resources[logicalId];
  if (resource === undefined) {
    throw new Error("参照先の resource がありません");
  }
  return resource.Properties;
};
const behaviorFor = (pathPattern: string): Behavior => {
  const found = otherBehaviors.find((behavior) => behavior.PathPattern === pathPattern);
  if (found === undefined) {
    throw new Error(`behavior がありません: ${pathPattern}`);
  }
  return found;
};
const originOf = (behavior: Behavior): Origin => {
  const found = config.Origins.find((origin) => origin.Id === behavior.TargetOriginId);
  if (found === undefined) {
    throw new Error(`origin がありません: ${behavior.TargetOriginId}`);
  }
  return found;
};
// 関数の種類と、その関数のコード。viewer request でなければ、CloudFront がオリジンへ送る前に動かない。
const functionsOf = (behavior: Behavior): { eventType: string; code: unknown }[] =>
  (behavior.FunctionAssociations ?? []).map((association) => ({
    eventType: association.EventType,
    code: propertiesOf(association.FunctionARN).FunctionCode,
  }));

const cachingDisabled = cloudfront.CachePolicy.CACHING_DISABLED.cachePolicyId;

// CloudFront の path pattern の `*` は、`/` を含む任意の文字列に一致する。query は照合しない。
// この stack の pattern は末尾にだけ `*` を持つので、正規表現を組み立てず、接頭辞で照合する。
const matchesPattern = (pattern: string, pathname: string): boolean =>
  pattern.endsWith("*") ? pathname.startsWith(pattern.slice(0, -1)) : pathname === pattern;

describe("DeliveryStack", () => {
  describe("振り分けるパス", () => {
    const backendPatterns = backendPrefixes.flatMap((prefix) => [prefix, `${prefix}/*`]);

    it("配信の約束の prefix は、prefix 自身とその下の二つの pattern、テレメトリは完全一致にする", () => {
      expect(otherBehaviors.map((behavior) => behavior.PathPattern)).toStrictEqual([
        ...backendPatterns,
        ...Object.values(telemetryPaths),
      ]);
    });

    // /login* のような pattern は /login-failed に一致して、画面を奪う。
    it.each(["/login-failed", "/session-expired", "/logged-out", "/orders", "/collect/x"])(
      "画面のパス %s はどの pattern にも一致しない",
      (pathname) => {
        const matched = otherBehaviors.filter((behavior) =>
          matchesPattern(String(behavior.PathPattern), pathname),
        );

        expect(matched).toStrictEqual([]);
      },
    );
  });

  // custom error response は distribution の全体に効き、バックエンドの 404 も index.html になる。
  it("custom error response を使わない", () => {
    expect(distribution?.Properties.DistributionConfig).not.toHaveProperty("CustomErrorResponses");
  });

  describe("S3", () => {
    it("非公開にし、TLS 以外を拒む", () => {
      template.hasResourceProperties("AWS::S3::Bucket", {
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
      });
      template.hasResourceProperties("AWS::S3::BucketPolicy", {
        PolicyDocument: {
          Statement: [
            {
              Action: "s3:*",
              Effect: "Deny",
              Condition: { Bool: { "aws:SecureTransport": "false" } },
            },
            {
              Action: "s3:GetObject",
              Effect: "Allow",
              Principal: { Service: "cloudfront.amazonaws.com" },
            },
          ],
        },
      });
    });

    it("Origin Access Control で、CloudFront からだけ読ませる", () => {
      template.resourceCountIs("AWS::CloudFront::OriginAccessControl", 1);
      expect(originOf(defaultBehavior)).toHaveProperty("S3OriginConfig");
    });

    it("GET と HEAD だけを許して cache し、viewer request の関数で index.html を返す", () => {
      expect(defaultBehavior.AllowedMethods).toStrictEqual(["GET", "HEAD"]);
      expect(defaultBehavior.CachePolicyId).toBe(
        cloudfront.CachePolicy.CACHING_OPTIMIZED.cachePolicyId,
      );
      expect(functionsOf(defaultBehavior)).toStrictEqual([
        { eventType: "viewer-request", code: indexHtmlFunctionCode },
      ]);
    });
  });

  describe("Response Headers Policy", () => {
    it("S3 の behavior だけに付ける", () => {
      expect(defaultBehavior.ResponseHeadersPolicyId).toBeDefined();
      expect(otherBehaviors.filter((behavior) => behavior.ResponseHeadersPolicyId)).toStrictEqual(
        [],
      );
    });

    // ヘッダの値の全体は response-headers-policy.test.ts が確かめる。ここでは、props の環境の値が届くことを確かめる。
    it("IdP の origin とテレメトリの有無を、配信の約束へ渡す", () => {
      const policy = propertiesOf(defaultBehavior.ResponseHeadersPolicyId)
        .ResponseHeadersPolicyConfig as {
        SecurityHeadersConfig: { ContentSecurityPolicy: { ContentSecurityPolicy: string } };
      };

      expect(policy.SecurityHeadersConfig.ContentSecurityPolicy.ContentSecurityPolicy).toBe(
        htmlHeaders({ idpOrigin, telemetryEnabled: true })["Content-Security-Policy"],
      );
    });
  });

  describe("バックエンドの behavior", () => {
    it.each(backendPrefixes.flatMap((prefix) => [prefix, `${prefix}/*`]))(
      "%s は VPC origin の ALB へ送り、cache せず、Cookie、query、Host を渡し、偽装できる forwarding の header を渡さない",
      (pattern) => {
        const behavior = behaviorFor(pattern);

        expect(originOf(behavior)).toHaveProperty("VpcOriginConfig");
        expect(behavior.CachePolicyId).toBe(cachingDisabled);
        expect(behavior.AllowedMethods).toHaveLength(7);
        // allExcept の一覧に Host が無いので、公開のホストを Host のまま届ける（ADR-136）。
        expect(
          propertiesOf(behavior.OriginRequestPolicyId).OriginRequestPolicyConfig,
        ).toMatchObject({
          HeadersConfig: {
            HeaderBehavior: "allExcept",
            Headers: ["Forwarded", "X-Forwarded-Host", "X-Forwarded-Port", "X-Forwarded-Prefix"],
          },
          CookiesConfig: { CookieBehavior: "all" },
          QueryStringsConfig: { QueryStringBehavior: "all" },
        });
        expect(functionsOf(behavior)).toStrictEqual([]);
      },
    );

    it("ALB へ HTTPS の 443 で送る", () => {
      template.hasResourceProperties("AWS::CloudFront::VpcOrigin", {
        VpcOriginEndpointConfig: { OriginProtocolPolicy: "https-only", HTTPSPort: 443 },
      });
    });
  });

  describe("テレメトリの behavior", () => {
    it.each(Object.values(telemetryPaths))(
      "%s は HTTPS の Collector へ POST を送り、cache せず、Cookie と header を渡さず、viewer request の関数で Authorization を消す",
      (pattern) => {
        const behavior = behaviorFor(pattern);

        expect(originOf(behavior)).toMatchObject({
          DomainName: "collector.example.com",
          CustomOriginConfig: { OriginProtocolPolicy: "https-only" },
        });
        expect(behavior.CachePolicyId).toBe(cachingDisabled);
        expect(behavior.AllowedMethods).toContain("POST");
        expect(
          propertiesOf(behavior.OriginRequestPolicyId).OriginRequestPolicyConfig,
        ).toMatchObject({
          HeadersConfig: { HeaderBehavior: "none" },
          CookiesConfig: { CookieBehavior: "none" },
          QueryStringsConfig: { QueryStringBehavior: "none" },
        });
        expect(functionsOf(behavior)).toStrictEqual([
          { eventType: "viewer-request", code: stripCredentialsFunctionCode },
        ]);
      },
    );
  });
});
