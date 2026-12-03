import { htmlHeaders, strictTransportSecurityMaxAgeSeconds } from "@frontend/delivery/headers";
import { backendPrefixes, telemetryPaths } from "@frontend/delivery/routes";
import { App, Stack } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { Certificate } from "aws-cdk-lib/aws-certificatemanager";
import { AllowedMethods, CachePolicy } from "aws-cdk-lib/aws-cloudfront";
import { Vpc } from "aws-cdk-lib/aws-ec2";
import { ApplicationLoadBalancer } from "aws-cdk-lib/aws-elasticloadbalancingv2";
import { describe, expect, it } from "vite-plus/test";

import { DeliveryStack } from "./delivery-stack.ts";
import { indexHtmlFunctionCode, stripCredentialsFunctionCode } from "./viewer-request-functions.ts";

const idpOrigin = "https://idp.example";
const cachingDisabled = CachePolicy.CACHING_DISABLED.cachePolicyId;

/** CloudFormation の Ref か Fn::GetAtt。 */
type Reference = { Ref: string } | { "Fn::GetAtt": [string, string] };

interface Behavior {
  PathPattern?: string;
  TargetOriginId: string;
  CachePolicyId: string;
  AllowedMethods: string[];
  OriginRequestPolicyId?: Reference;
  ResponseHeadersPolicyId?: Reference;
  FunctionAssociations?: { FunctionARN: Reference }[];
}

interface Origin {
  Id: string;
  DomainName: unknown;
  S3OriginConfig?: unknown;
  VpcOriginConfig?: unknown;
  CustomOriginConfig?: unknown;
}

interface DistributionConfig {
  DefaultCacheBehavior: Behavior;
  CacheBehaviors: Behavior[];
  Origins: Origin[];
  CustomErrorResponses?: unknown;
}

interface Synthesized {
  template: Template;
  resources: Record<string, { Properties: Record<string, unknown> }>;
  config: DistributionConfig;
}

const synthesize = (telemetryEnabled: boolean): Synthesized => {
  const app = new App();
  const network = new Stack(app, "Network", {
    env: { account: "123456789012", region: "ap-northeast-1" },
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
    backendLoadBalancer: new ApplicationLoadBalancer(network, "Alb", {
      vpc: new Vpc(network, "Vpc"),
      internetFacing: false,
    }),
    collectorDomainName: "collector.example.com",
    idpOrigin,
    telemetryEnabled,
  });
  const template = Template.fromStack(stack);
  const resources = template.toJSON().Resources as Synthesized["resources"];
  const [distribution] = Object.values(template.findResources("AWS::CloudFront::Distribution"));
  return {
    template,
    resources,
    config: distribution?.Properties.DistributionConfig as DistributionConfig,
  };
};

const logicalIdOf = (reference: Reference | undefined): string => {
  if (reference === undefined) {
    throw new Error("参照がありません");
  }
  return "Ref" in reference ? reference.Ref : reference["Fn::GetAtt"][0];
};

describe("DeliveryStack", () => {
  const { template, resources, config } = synthesize(true);
  const [defaultBehavior, ...otherBehaviors] = [
    config.DefaultCacheBehavior,
    ...config.CacheBehaviors,
  ] as [Behavior, ...Behavior[]];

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
  const requestPolicyOf = (behavior: Behavior): Record<string, unknown> =>
    resources[logicalIdOf(behavior.OriginRequestPolicyId)]?.Properties
      .OriginRequestPolicyConfig as Record<string, unknown>;
  const functionCodeOf = (behavior: Behavior): string[] =>
    (behavior.FunctionAssociations ?? []).map(
      (association) =>
        resources[logicalIdOf(association.FunctionARN)]?.Properties.FunctionCode as string,
    );

  const backendPatterns = backendPrefixes.flatMap((prefix) => [prefix, `${prefix}/*`]);
  const telemetryPatterns = Object.values(telemetryPaths);

  it("振り分けるパスは、配信の約束の prefix の二つの pattern と、テレメトリの完全一致だけにする", () => {
    expect(otherBehaviors.map((behavior) => behavior.PathPattern)).toStrictEqual([
      ...backendPatterns,
      ...telemetryPatterns,
    ]);
  });

  // custom error response は distribution の全体に効き、バックエンドの 404 も index.html になる。
  it("custom error response を使わない", () => {
    expect(config).not.toHaveProperty("CustomErrorResponses");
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
    it("S3 を origin にし、GET と HEAD だけを許して cache する", () => {
      expect(originOf(defaultBehavior)).toHaveProperty("S3OriginConfig");
      expect(defaultBehavior.AllowedMethods).toStrictEqual(["GET", "HEAD"]);
      expect(defaultBehavior.CachePolicyId).toBe(CachePolicy.CACHING_OPTIMIZED.cachePolicyId);
    });

    it("index.html を返す関数を付ける", () => {
      expect(functionCodeOf(defaultBehavior)).toStrictEqual([indexHtmlFunctionCode]);
    });
  });

  // CloudFront は、これらを customHeadersBehavior に置くと作成の時に拒む。
  const securityHeaderNames = [
    "Content-Security-Policy",
    "Referrer-Policy",
    "X-Content-Type-Options",
    "X-Frame-Options",
    "Strict-Transport-Security",
  ];

  describe.each([true, false])("Response Headers Policy（テレメトリ %s）", (telemetryEnabled) => {
    const { resources: policyResources, config: policyConfig } = synthesize(telemetryEnabled);
    const delivered = htmlHeaders({ idpOrigin, telemetryEnabled });
    const policy = policyResources[
      logicalIdOf(policyConfig.DefaultCacheBehavior.ResponseHeadersPolicyId)
    ]?.Properties.ResponseHeadersPolicyConfig as {
      SecurityHeadersConfig: unknown;
      CustomHeadersConfig: { Items: { Header: string }[] };
    };

    it("配信の約束のヘッダの値を付ける", () => {
      expect(policy.SecurityHeadersConfig).toStrictEqual({
        ContentSecurityPolicy: {
          ContentSecurityPolicy: delivered["Content-Security-Policy"],
          Override: true,
        },
        ContentTypeOptions: { Override: true },
        FrameOptions: { FrameOption: delivered["X-Frame-Options"], Override: true },
        ReferrerPolicy: { ReferrerPolicy: delivered["Referrer-Policy"], Override: true },
        StrictTransportSecurity: {
          AccessControlMaxAgeSec: strictTransportSecurityMaxAgeSeconds,
          IncludeSubdomains: false,
          Preload: false,
          Override: true,
        },
      });
      expect(delivered["X-Content-Type-Options"]).toBe("nosniff");
      expect(policy.CustomHeadersConfig.Items).toStrictEqual(
        [
          ["Permissions-Policy", delivered["Permissions-Policy"]],
          ["Cross-Origin-Opener-Policy", delivered["Cross-Origin-Opener-Policy"]],
          ...(delivered["Reporting-Endpoints"] === undefined
            ? []
            : [["Reporting-Endpoints", delivered["Reporting-Endpoints"]]]),
        ].map(([Header, Value]) => ({ Header, Value, Override: true })),
      );
    });

    it("CloudFront が拒むヘッダを、custom header に置かない", () => {
      const names = policy.CustomHeadersConfig.Items.map((item) => item.Header);

      expect(names.filter((name) => securityHeaderNames.includes(name))).toStrictEqual([]);
    });
  });

  it("S3 の behavior だけに Response Headers Policy を付ける", () => {
    expect(defaultBehavior.ResponseHeadersPolicyId).toBeDefined();
    expect(otherBehaviors.filter((behavior) => behavior.ResponseHeadersPolicyId)).toStrictEqual([]);
  });

  // Response Headers Policy の CSP の値の上限は、既定で 1,783 文字である。
  it("CSP の値が Response Headers Policy の上限に収まる", () => {
    template.hasResourceProperties("AWS::CloudFront::ResponseHeadersPolicy", {
      ResponseHeadersPolicyConfig: {
        SecurityHeadersConfig: {
          ContentSecurityPolicy: { ContentSecurityPolicy: Match.stringLikeRegexp("^.{1,1783}$") },
        },
      },
    });
  });

  describe("バックエンドの behavior", () => {
    it.each(backendPatterns)(
      "%s は VPC origin の ALB へ送り、cache せず、Cookie、query、Host を渡し、偽装できる forwarding の header を渡さない",
      (pattern) => {
        const behavior = behaviorFor(pattern);

        expect(originOf(behavior)).toHaveProperty("VpcOriginConfig");
        expect(behavior.CachePolicyId).toBe(cachingDisabled);
        expect(behavior.AllowedMethods).toStrictEqual(AllowedMethods.ALLOW_ALL.methods);
        // allExcept の一覧に Host が無いので、公開のホストを Host のまま届ける（ADR-136）。
        expect(requestPolicyOf(behavior)).toMatchObject({
          HeadersConfig: {
            HeaderBehavior: "allExcept",
            Headers: ["Forwarded", "X-Forwarded-Host", "X-Forwarded-Port", "X-Forwarded-Prefix"],
          },
          CookiesConfig: { CookieBehavior: "all" },
          QueryStringsConfig: { QueryStringBehavior: "all" },
        });
        expect(functionCodeOf(behavior)).toStrictEqual([]);
      },
    );

    it("ALB へ HTTPS の 443 で送る", () => {
      template.hasResourceProperties("AWS::CloudFront::VpcOrigin", {
        VpcOriginEndpointConfig: { OriginProtocolPolicy: "https-only", HTTPSPort: 443 },
      });
    });
  });

  describe("テレメトリの behavior", () => {
    it.each(telemetryPatterns)(
      "%s は Collector へ送り、cache せず、Cookie と header を渡さず、Authorization を消す関数を付ける",
      (pattern) => {
        const behavior = behaviorFor(pattern);

        expect(originOf(behavior).DomainName).toBe("collector.example.com");
        expect(behavior.CachePolicyId).toBe(cachingDisabled);
        expect(requestPolicyOf(behavior)).toMatchObject({
          HeadersConfig: { HeaderBehavior: "none" },
          CookiesConfig: { CookieBehavior: "none" },
          QueryStringsConfig: { QueryStringBehavior: "none" },
        });
        expect(functionCodeOf(behavior)).toStrictEqual([stripCredentialsFunctionCode]);
      },
    );
  });
});
