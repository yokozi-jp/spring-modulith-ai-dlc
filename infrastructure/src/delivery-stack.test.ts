import { htmlHeaders } from "@frontend/delivery/headers";
import { backendPrefixes, telemetryPaths } from "@frontend/delivery/routes";
import { App, Stack } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { Certificate } from "aws-cdk-lib/aws-certificatemanager";
import { Vpc } from "aws-cdk-lib/aws-ec2";
import { ApplicationLoadBalancer } from "aws-cdk-lib/aws-elasticloadbalancingv2";
import { describe, expect, it } from "vite-plus/test";

import { DeliveryStack } from "./delivery-stack.ts";

const idpOrigin = "https://idp.example";
// CloudFront の managed の CachingDisabled と CachingOptimized。
const cachingDisabled = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad";
const cachingOptimized = "658327ea-f89d-4fab-a63d-7e88639e58f6";

interface Behavior {
  PathPattern?: string;
  CachePolicyId: string;
  OriginRequestPolicyId?: string;
  ResponseHeadersPolicyId?: string;
  FunctionAssociations?: { FunctionARN: unknown }[];
  AllowedMethods: string[];
}

const synthesize = (telemetryEnabled: boolean): Template => {
  const app = new App();
  const network = new Stack(app, "Network", {
    env: { account: "123456789012", region: "ap-northeast-1" },
  });
  const backendLoadBalancer = new ApplicationLoadBalancer(network, "Alb", {
    vpc: new Vpc(network, "Vpc"),
    internetFacing: false,
  });
  const stack = new DeliveryStack(app, "Delivery", {
    env: { account: "123456789012", region: "us-east-1" },
    crossRegionReferences: true,
    domainName: "app.example.com",
    certificate: Certificate.fromCertificateArn(
      network,
      "Certificate",
      "arn:aws:acm:us-east-1:123456789012:certificate/00000000-0000-0000-0000-000000000000",
    ),
    backendLoadBalancer,
    collectorDomainName: "collector.example.com",
    idpOrigin,
    telemetryEnabled,
  });
  return Template.fromStack(stack);
};

const distributionOf = (
  template: Template,
): { Config: Record<string, unknown>; behaviors: Behavior[] } => {
  const [distribution] = Object.values(template.findResources("AWS::CloudFront::Distribution"));
  const config = distribution?.Properties.DistributionConfig as Record<string, unknown>;
  return {
    Config: config,
    behaviors: [
      config.DefaultCacheBehavior,
      ...(config.CacheBehaviors as Behavior[]),
    ] as Behavior[],
  };
};

const behaviorFor = (behaviors: Behavior[], pathPattern: string): Behavior => {
  const found = behaviors.find((behavior) => behavior.PathPattern === pathPattern);
  if (found === undefined) {
    throw new Error(`behavior がありません: ${pathPattern}`);
  }
  return found;
};

const requestPolicies = (template: Template): Record<string, Record<string, unknown>> =>
  Object.fromEntries(
    Object.entries(template.findResources("AWS::CloudFront::OriginRequestPolicy")).map(
      ([logicalId, resource]) => [logicalId, resource.Properties.OriginRequestPolicyConfig],
    ),
  );

const policyOf = (template: Template, behavior: Behavior): Record<string, unknown> => {
  const reference = behavior.OriginRequestPolicyId as unknown as { Ref: string };
  const policy = requestPolicies(template)[reference.Ref];
  if (policy === undefined) {
    throw new Error("origin request policy がありません");
  }
  return policy;
};

describe("DeliveryStack", () => {
  const template = synthesize(true);
  const { Config, behaviors } = distributionOf(template);

  it("振り分けるパスは、配信の約束の prefix の二つの pattern と、テレメトリの完全一致だけにする", () => {
    const patterns = behaviors.slice(1).map((behavior) => behavior.PathPattern);

    expect(patterns).toStrictEqual([
      ...backendPrefixes.flatMap((prefix) => [prefix, `${prefix}/*`]),
      ...Object.values(telemetryPaths),
    ]);
  });

  // custom error response は distribution の全体に効き、バックエンドの 404 も index.html になる。
  it("custom error response を使わない", () => {
    expect(Config).not.toHaveProperty("CustomErrorResponses");
  });

  it("S3 を非公開にし、Origin Access Control で CloudFront からだけ読ませる", () => {
    template.hasResourceProperties("AWS::S3::Bucket", {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
    template.resourceCountIs("AWS::CloudFront::OriginAccessControl", 1);
  });

  describe("S3 の既定の behavior", () => {
    const [defaultBehavior] = behaviors;

    it("配信の約束のヘッダと HSTS を、Response Headers Policy で付ける", () => {
      template.hasResourceProperties("AWS::CloudFront::ResponseHeadersPolicy", {
        ResponseHeadersPolicyConfig: {
          CustomHeadersConfig: {
            Items: Object.entries({
              ...htmlHeaders({ idpOrigin, telemetryEnabled: true }),
              "Strict-Transport-Security": "max-age=31536000",
            }).map(([Header, Value]) => ({ Header, Value, Override: true })),
          },
        },
      });
      expect(defaultBehavior?.ResponseHeadersPolicyId).toBeDefined();
    });

    it("バックエンドとテレメトリの behavior には、Response Headers Policy を付けない", () => {
      const others = behaviors.slice(1).filter((behavior) => behavior.ResponseHeadersPolicyId);

      expect(others).toStrictEqual([]);
    });

    it("GET と HEAD だけを許し、cache し、index.html を返す関数を付ける", () => {
      expect(defaultBehavior?.AllowedMethods).toStrictEqual(["GET", "HEAD"]);
      expect(defaultBehavior?.CachePolicyId).toBe(cachingOptimized);
      expect(defaultBehavior?.FunctionAssociations).toHaveLength(1);
    });
  });

  describe("バックエンドの behavior", () => {
    const patterns = backendPrefixes.flatMap((prefix) => [prefix, `${prefix}/*`]);

    it.each(patterns)(
      "%s は cache せず、Cookie、query、Host を渡し、偽装できる forwarding の header を渡さない",
      (pattern) => {
        const behavior = behaviorFor(behaviors, pattern);

        expect(behavior.CachePolicyId).toBe(cachingDisabled);
        expect(behavior.AllowedMethods).toHaveLength(7);
        expect(policyOf(template, behavior)).toMatchObject({
          HeadersConfig: {
            HeaderBehavior: "allExcept",
            Headers: ["Forwarded", "X-Forwarded-Host", "X-Forwarded-Port", "X-Forwarded-Prefix"],
          },
          CookiesConfig: { CookieBehavior: "all" },
          QueryStringsConfig: { QueryStringBehavior: "all" },
        });
      },
    );

    // ADR-136 は、公開のホストを Host のまま届けることを前提にする。
    it("Host を除かない", () => {
      const behavior = behaviorFor(behaviors, "/api/*");
      const headers = (policyOf(template, behavior).HeadersConfig as { Headers: string[] }).Headers;

      expect(headers).not.toContain("Host");
    });

    it("ALB へ HTTPS の 443 で送る", () => {
      template.hasResourceProperties("AWS::CloudFront::VpcOrigin", {
        VpcOriginEndpointConfig: { OriginProtocolPolicy: "https-only", HTTPSPort: 443 },
      });
    });
  });

  describe("テレメトリの behavior", () => {
    it.each(Object.values(telemetryPaths))(
      "%s は cache せず、Cookie と header を渡さず、Authorization を消す関数を付ける",
      (pattern) => {
        const behavior = behaviorFor(behaviors, pattern);

        expect(behavior.CachePolicyId).toBe(cachingDisabled);
        expect(policyOf(template, behavior)).toMatchObject({
          HeadersConfig: { HeaderBehavior: "none" },
          CookiesConfig: { CookieBehavior: "none" },
          QueryStringsConfig: { QueryStringBehavior: "none" },
        });
        expect(behavior.FunctionAssociations).toHaveLength(1);
      },
    );

    it("Authorization を消す関数は、テレメトリだけに付ける", () => {
      const withFunction = behaviors
        .filter((behavior) => behavior.FunctionAssociations)
        .map((behavior) => behavior.PathPattern);

      expect(withFunction).toStrictEqual([undefined, ...Object.values(telemetryPaths)]);
    });
  });

  // Response Headers Policy の CSP の値の上限は、既定で 1,783 文字である。
  it("CSP の値が Response Headers Policy の上限に収まる", () => {
    const csp = htmlHeaders({ idpOrigin, telemetryEnabled: true })["Content-Security-Policy"];

    expect(csp.length).toBeLessThanOrEqual(1783);
  });

  it("テレメトリが無効なら、CSP の報告のヘッダを付けない", () => {
    synthesize(false).hasResourceProperties("AWS::CloudFront::ResponseHeadersPolicy", {
      ResponseHeadersPolicyConfig: {
        CustomHeadersConfig: {
          Items: Object.entries({
            ...htmlHeaders({ idpOrigin, telemetryEnabled: false }),
            "Strict-Transport-Security": "max-age=31536000",
          }).map(([Header, Value]) => ({ Header, Value, Override: true })),
        },
      },
    });
    expect(Object.keys(htmlHeaders({ idpOrigin, telemetryEnabled: false }))).not.toContain(
      "Reporting-Endpoints",
    );
  });
});
