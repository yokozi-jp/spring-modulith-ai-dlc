# infrastructure

フロントエンドの配信（S3 と CloudFront）を AWS CDK（TypeScript）で定義する。
設計の理由は [ADR-148](../docs/adr/ADR-148-deliver-frontend-with-s3-and-cloudfront.md)、満たす条件は [フロントエンドのビルドと配信](../docs/frontend/build-and-delivery.md) にある。

- `src/delivery-stack.ts`：S3、CloudFront の distribution、Response Headers Policy、CloudFront Function、behavior の定義。ヘッダの値と path は `@frontend/delivery` から読む。
- `src/viewer-request-functions.ts`：CloudFront Function のコード。`index.html` を返す条件は `@frontend/delivery/routes` の関数の本文を埋め込む。

`frontend/pnpm-workspace.yaml` の workspace のメンバーなので、依存は `frontend/` で `pnpm install` する。
テストは `frontend/` で `vp run --recursive test`、検査は `task fe-check` で実行する。
デプロイの入口（`bin/`、`cdk.json`）は、デプロイの手順を決めるときに足す。
