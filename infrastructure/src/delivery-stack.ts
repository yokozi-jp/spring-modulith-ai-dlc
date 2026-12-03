import { htmlHeaders } from "@frontend/delivery/headers";
import type { HtmlHeadersOptions } from "@frontend/delivery/headers";
import { backendPrefixes, telemetryPaths } from "@frontend/delivery/routes";
import { RemovalPolicy, Stack } from "aws-cdk-lib";
import type { StackProps } from "aws-cdk-lib";
import type { ICertificate } from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import type { IApplicationLoadBalancer } from "aws-cdk-lib/aws-elasticloadbalancingv2";
import { BlockPublicAccess, Bucket, BucketEncryption } from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";

import { responseHeadersPolicyPropsFor } from "./response-headers-policy.ts";
import { indexHtmlFunctionCode, stripCredentialsFunctionCode } from "./viewer-request-functions.ts";

export interface DeliveryStackProps extends StackProps, HtmlHeadersOptions {
  /** 公開のドメイン。バックエンドへ Host のまま届けるので、ALB はこの名前の証明書で TLS を受ける（ADR-136、ADR-148）。 */
  domainName: string;
  /** CloudFront 用の証明書（us-east-1）。 */
  certificate: ICertificate;
  /** CloudFront の VPC オリジンにする、インターネットへ公開しない ALB。HTTPS の 443 で受ける。 */
  backendLoadBalancer: IApplicationLoadBalancer;
  /**
   * ブラウザのテレメトリの受け口（ADR-068 の gateway）。
   * HTTPS の 443 で受け、/collect と /csp-report を path で振り分ける gateway を前提にする。
   * CloudFront を通らない直接の要求は、gateway 側の入口（WAF など）で制限する。
   */
  collectorDomainName: string;
}

// 公開の入口がバックエンドへ届けない forwarding 系の header。viewer が偽装した値を、ALB の後ろの Spring が信用しないようにする。
// Host は ADR-136 のため届ける。X-Forwarded-Proto は CloudFront が常に消し、ALB が付ける。
// X-Forwarded-For は除けない。CloudFront は viewer の値の後ろへ接続元の IP を足すので、先頭の値は viewer が決められる。
const spoofableForwardingHeaders = [
  "Forwarded",
  "X-Forwarded-Host",
  "X-Forwarded-Port",
  "X-Forwarded-Prefix",
];

export class DeliveryStack extends Stack {
  constructor(scope: Construct, id: string, props: DeliveryStackProps) {
    super(scope, id, props);

    const bucket = new Bucket(this, "Site", {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // ヘッダの値の正本は配信の約束にある。Response Headers Policy は S3 の behavior だけに付け、バックエンドの応答のヘッダとは重ねない（ADR-014）。
    const htmlHeadersPolicy = new cloudfront.ResponseHeadersPolicy(
      this,
      "HtmlHeaders",
      responseHeadersPolicyPropsFor(htmlHeaders(props)),
    );

    const indexHtmlFunction = new cloudfront.Function(this, "IndexHtml", {
      code: cloudfront.FunctionCode.fromInline(indexHtmlFunctionCode),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
    });
    const stripCredentialsFunction = new cloudfront.Function(this, "StripCredentials", {
      code: cloudfront.FunctionCode.fromInline(stripCredentialsFunctionCode),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
    });

    const backendBehavior: cloudfront.BehaviorOptions = {
      origin: origins.VpcOrigin.withApplicationLoadBalancer(props.backendLoadBalancer, {
        protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
        httpsPort: 443,
      }),
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      originRequestPolicy: new cloudfront.OriginRequestPolicy(this, "BackendOriginRequest", {
        headerBehavior: cloudfront.OriginRequestHeaderBehavior.denyList(
          ...spoofableForwardingHeaders,
        ),
        cookieBehavior: cloudfront.OriginRequestCookieBehavior.all(),
        queryStringBehavior: cloudfront.OriginRequestQueryStringBehavior.all(),
      }),
    };

    const telemetryBehavior: cloudfront.BehaviorOptions = {
      origin: new origins.HttpOrigin(props.collectorDomainName, {
        protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
      }),
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      originRequestPolicy: new cloudfront.OriginRequestPolicy(this, "TelemetryOriginRequest", {
        headerBehavior: cloudfront.OriginRequestHeaderBehavior.none(),
        cookieBehavior: cloudfront.OriginRequestCookieBehavior.none(),
        queryStringBehavior: cloudfront.OriginRequestQueryStringBehavior.none(),
      }),
      functionAssociations: [
        {
          function: stripCredentialsFunction,
          eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
        },
      ],
    };

    // /<prefix> と /<prefix>/* の二つにして、segment の境界で一致させる。/login* は /login-failed に一致するので使わない。
    const backendPatterns = backendPrefixes.flatMap((prefix) => [prefix, `${prefix}/*`]);
    // 完全一致。/collect/* のような下のパスは S3 の behavior に残り、画面になる。
    const telemetryPatterns = Object.values(telemetryPaths);

    // custom error response は distribution の全体に効き、バックエンドの 404 も index.html に置き換えるので使わない。
    new cloudfront.Distribution(this, "Distribution", {
      domainNames: [props.domainName],
      certificate: props.certificate,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: htmlHeadersPolicy,
        functionAssociations: [
          {
            function: indexHtmlFunction,
            eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
          },
        ],
      },
      additionalBehaviors: {
        ...Object.fromEntries(backendPatterns.map((pattern) => [pattern, backendBehavior])),
        ...Object.fromEntries(telemetryPatterns.map((pattern) => [pattern, telemetryBehavior])),
      },
    });
  }
}
