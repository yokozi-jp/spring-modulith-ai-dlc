// oxlint-disable max-lines -- Vite の設定の契約（port、proxy、CSP、テレメトリ）を 1 つの設定ファイルの test に集めるため、行数で分割しない。
// oxlint-disable-next-line import/no-nodejs-modules -- Vite の proxy の hop を通すため、listen と応答を event で待つ。
import { once } from "node:events";
// oxlint-disable-next-line import/no-nodejs-modules -- 設定が読む version.txt と ZAP の設定を、テストでも同じ場所から読んで比べる。preview が配る dist の見立ても作る。
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
// oxlint-disable-next-line import/no-nodejs-modules -- Vite の proxy の hop を通すため、偽の受け口と request を node:http で作る（fetch は lint で禁止）。
import { createServer as createHttpServer, request } from "node:http";
// oxlint-disable-next-line import/no-nodejs-modules -- 偽の受け口が受けた header の型。
import type { IncomingHttpHeaders, Server } from "node:http";
// oxlint-disable-next-line import/no-nodejs-modules -- listen した server のポートを型で取り出す。
import type { AddressInfo } from "node:net";
// oxlint-disable-next-line import/no-nodejs-modules -- preview が配る dist の見立てを、一時ディレクトリへ作る。
import { tmpdir } from "node:os";
// oxlint-disable-next-line import/no-nodejs-modules -- preview が配る dist の見立ての path を作る。
import nodePath from "node:path";

import { backendPrefixes, backendProxyKey } from "@frontend/delivery/routes";
import { http, passthrough } from "msw";
import { createServer, preview, resolveConfig } from "vite-plus";
import type { PreviewServer, ViteDevServer } from "vite-plus";
import { describe, expect, it, vi } from "vite-plus/test";

import { server as mswServer } from "./src/testing/msw";

const cspReportingEndpoints = 'csp-endpoint="/csp-report"';

const lastDirective = (contentSecurityPolicy: unknown): string | undefined =>
  String(contentSecurityPolicy).split(";").at(-1)?.trim();

const credentialHeaders = new Set(["cookie", "authorization", "proxy-authorization"]);

const tcpAddressOf = (address: AddressInfo | string | null | undefined): AddressInfo => {
  if (address === null || address === undefined || typeof address === "string") {
    throw new TypeError("Server is not listening on a TCP port");
  }
  return address;
};

// 偽の Collector。受けた request の path と header を記録して 200 を返し、Vite の転送先をこの port にする。
// proxy の転送先は http://localhost:<port> なので、同じ名前で解決した address で待ち受ける。
const startCollector = async (): Promise<{
  collector: Server;
  received: { path?: string; headers?: IncomingHttpHeaders };
}> => {
  const received: { path?: string; headers?: IncomingHttpHeaders } = {};
  const collector = createHttpServer((req, res) => {
    received.path = req.url;
    received.headers = req.headers;
    res.end();
  });
  collector.listen(0, "localhost");
  await once(collector, "listening");
  const port = String(tcpAddressOf(collector.address()).port);
  vi.stubEnv("OTEL_CSP_REPORT_HTTP_PORT", port);
  vi.stubEnv("OTEL_FARO_HTTP_PORT", port);
  vi.stubEnv("FRONTEND_OTEL_ENABLED", "false");
  // 共有の MSW は未登録の request を失敗させるので、この hop だけは実際の通信に通す。
  mswServer.use(http.all("*", () => passthrough()));
  return { collector, received };
};

// ブラウザの Reporting API と同じく、Cookie などの資格情報を付けて送る。
// Vite は localhost で待ち受け、OS によって ::1 と 127.0.0.1 のどちらかに束ねるので、実際に束ねた address へ送る。
const postWithCredentials = (
  { address, port }: AddressInfo,
  path: string,
): Promise<number | undefined> =>
  // oxlint-disable-next-line promise/avoid-new -- events.once は応答を any で返すので、型の付いた callback を Promise で待つ。
  new Promise<number | undefined>((resolve, reject) => {
    const req = request(
      {
        host: address,
        port,
        path,
        method: "POST",
        headers: {
          Cookie: "__Host-APP_SESSION=secret",
          Authorization: "Bearer secret",
          "Proxy-Authorization": "Basic secret",
          "Content-Type": "application/reports+json",
        },
      },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      },
    );
    req.on("error", reject);
    req.end("[]");
  });

const get = (
  { address, port }: AddressInfo,
  method: string,
  pathname: string,
): Promise<{ status: number | undefined; body: string }> =>
  // oxlint-disable-next-line promise/avoid-new -- node:http の callback を Promise で待つ（fetch は lint で禁止）。
  new Promise((resolve, reject) => {
    const req = request(
      { host: address, port, path: pathname, method, headers: { Accept: "*/*" } },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
        });
        response.on("end", () => {
          resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString() });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });

// index.html とファイル 1 つだけの dist。
const createDistribution = (): string => {
  const distribution = mkdtempSync(nodePath.join(tmpdir(), "preview-dist-"));
  mkdirSync(nodePath.join(distribution, "assets"));
  writeFileSync(nodePath.join(distribution, "index.html"), "spa");
  writeFileSync(nodePath.join(distribution, "assets/app.js"), "asset");
  return distribution;
};

// 本文が "backend" の偽のバックエンド。preview の proxy の転送先をこの port にする。
const startFakeBackend = async (): Promise<Server> => {
  const backend = createHttpServer((_request, response) => {
    response.end("backend");
  });
  backend.listen(0, "localhost");
  await once(backend, "listening");
  const { port } = tcpAddressOf(backend.address());
  vi.stubEnv("SERVER_PORT", String(port));
  // 共有の MSW は未登録の request を失敗させるので、preview の proxy の hop は実際の通信に通す。
  mswServer.use(http.all("*", () => passthrough()));
  return backend;
};

const startPreviewWithBackend = async (): Promise<{
  address: AddressInfo;
  stop: () => Promise<void>;
}> => {
  const distribution = createDistribution();
  const backend = await startFakeBackend();
  const server: PreviewServer = await preview({
    mode: "test",
    logLevel: "silent",
    build: { outDir: distribution },
    preview: { host: "localhost", port: 0, strictPort: false },
  });
  return {
    address: tcpAddressOf(server.httpServer.address()),
    stop: async () => {
      await server.close();
      backend.close();
      rmSync(distribution, { recursive: true, force: true });
    },
  };
};

const createDevelopmentServer = (): Promise<ViteDevServer> =>
  createServer({ mode: "development", server: { middlewareMode: true } });

const enableTelemetry = (): void => {
  vi.stubEnv("FRONTEND_OTEL_ENABLED", "true");
  vi.stubEnv("FRONTEND_OTEL_SERVICE_NAME", "demo-web");
  vi.stubEnv("OTEL_SERVICE_NAMESPACE", "demo");
  vi.stubEnv("OTEL_DEPLOYMENT_ENVIRONMENT_NAME", "test");
};

// 実際に Vite の設定を読み込み開発サーバーを生成するため、所要時間は CPU の空きに比例する。
// 開発サーバーの生成はほかのテストより重いので、vite.config.ts の testTimeout（30 秒）より長くする。
// ponytail: タイムアウトは性能の検証ではなくハング検出のためなので、pre-push の並列実行の負荷にも余裕を持たせた 60 秒にする。
describe("Vite の設定", { timeout: 60_000 }, () => {
  it("開発サーバーのオリジンを固定し、proxy の転送先に SERVER_PORT を使う", async () => {
    vi.stubEnv("SERVER_PORT", "19090");
    const server = await createDevelopmentServer();

    try {
      expect(server.config.server.port).toBe(5173);
      expect(server.config.server.strictPort).toBe(true);
      const { proxy } = server.config.server;
      if (!proxy) {
        throw new Error("Development proxy not configured");
      }
      expect(proxy[backendProxyKey]).toMatchObject({
        target: "http://localhost:19090",
        changeOrigin: false,
      });
    } finally {
      await server.close();
    }
  });

  it("React Refresh の preamble と CSP の header に HTML の nonce を使う", async () => {
    const server = await createDevelopmentServer();

    try {
      const nonce = server.config.html?.cspNonce;
      if (typeof nonce !== "string" || nonce === "") {
        throw new Error("Development CSP nonce not configured");
      }
      expect(nonce).toMatch(/^[0-9a-f]{32}$/u);
      expect(server.config.server.headers?.["Content-Security-Policy"]).toContain(
        `script-src 'self' 'nonce-${nonce}'`,
      );

      const html = await server.transformIndexHtml(
        "/",
        '<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
      );
      expect(html).toContain(
        `<script type="module" nonce="${nonce}">import { injectIntoGlobalHook }`,
      );
    } finally {
      await server.close();
    }
  });

  it("開発時の form-action で、ログアウトの redirect 先の IdP のオリジンを許可する", async () => {
    vi.stubEnv("OIDC_ISSUER_URI", "http://localhost:18181/realms/x");
    const server = await createDevelopmentServer();

    try {
      expect(server.config.server.headers?.["Content-Security-Policy"]).toContain(
        "form-action 'self' http://localhost:18181;",
      );
    } finally {
      await server.close();
    }
  });

  it("本番の CSP に開発時だけの許可を含めない", async () => {
    const config = await resolveConfig({}, "build", "production");
    const contentSecurityPolicy = config.server.headers?.["Content-Security-Policy"];
    if (typeof contentSecurityPolicy !== "string") {
      throw new TypeError("Production CSP header not configured");
    }

    expect(config.html?.cspNonce).toBeUndefined();
    expect(contentSecurityPolicy).not.toContain("'nonce-");
    // 本番の connect-src は自オリジンのみで、開発用の WebSocket 許可などへ拡張しない。
    const connectSrc = contentSecurityPolicy
      .split(";")
      .map((directive) => directive.trim())
      .find((directive) => directive.startsWith("connect-src"));
    expect(connectSrc).toBe("connect-src 'self'");
    expect(config.preview.headers?.["Content-Security-Policy"]).toBe(contentSecurityPolicy);
  });

  // CSP 違反の報告（ADR-068）。ブラウザが同一オリジンの /csp-report へ送る。
  describe("CSP 違反の報告", () => {
    it("開発時は同一オリジンの endpoint へ報告する", async () => {
      enableTelemetry();
      const server = await createDevelopmentServer();

      try {
        const { headers } = server.config.server;
        expect(headers?.["Reporting-Endpoints"]).toBe(cspReportingEndpoints);
        expect(lastDirective(headers?.["Content-Security-Policy"])).toBe("report-to csp-endpoint");
      } finally {
        await server.close();
      }
    });

    it("本番と preview では同一オリジンの endpoint へ報告する", async () => {
      enableTelemetry();
      const config = await resolveConfig({}, "build", "production");

      for (const headers of [config.server.headers, config.preview.headers]) {
        expect(headers?.["Reporting-Endpoints"]).toBe(cspReportingEndpoints);
        expect(lastDirective(headers?.["Content-Security-Policy"])).toBe("report-to csp-endpoint");
      }
    });

    // 無効のビルドは利用者のデータを集めないので、ブラウザ自身が送る報告も止める（#863）。
    it("テレメトリが無効なら、開発、本番、preview のどれでも報告させない", async () => {
      vi.stubEnv("FRONTEND_OTEL_ENABLED", "false");
      const server = await createDevelopmentServer();

      try {
        const config = await resolveConfig({}, "build", "production");
        for (const headers of [
          server.config.server.headers,
          config.server.headers,
          config.preview.headers,
        ]) {
          expect(headers).not.toHaveProperty("Reporting-Endpoints");
          expect(headers?.["Content-Security-Policy"]).toMatch(/connect-src 'self'/u);
          expect(headers?.["Content-Security-Policy"]).not.toContain("report-to");
        }
      } finally {
        await server.close();
      }
    });

    it("/csp-report だけを OTEL_CSP_REPORT_HTTP_PORT の webhook_event receiver へ転送する", async () => {
      vi.stubEnv("FRONTEND_OTEL_ENABLED", "false");
      vi.stubEnv("OTEL_CSP_REPORT_HTTP_PORT", "19348");
      const server = await createDevelopmentServer();

      try {
        expect(server.config.server.proxy?.["^/csp-report$"]).toMatchObject({
          target: "http://localhost:19348",
          changeOrigin: false,
        });
      } finally {
        await server.close();
      }
    });

    it("preview でも /csp-report を転送する", async () => {
      vi.stubEnv("FRONTEND_OTEL_ENABLED", "false");
      vi.stubEnv("OTEL_CSP_REPORT_HTTP_PORT", "19349");
      const config = await resolveConfig(
        { mode: "test" },
        "serve",
        "production",
        "production",
        true,
      );

      expect(config.preview.proxy?.["^/csp-report$"]).toMatchObject({
        target: "http://localhost:19349",
        changeOrigin: false,
      });
    });

    // 実際の proxy の hop を通し、資格情報の header が Collector へ届かないことを確かめる（ADR-068）。
    it.each(["/csp-report", "/collect"])(
      "%s は資格情報の header を除いて Collector へ転送する",
      async (path) => {
        const { collector, received } = await startCollector();
        const server = await createServer({
          mode: "development",
          logLevel: "silent",
          server: { port: 0, strictPort: false, hmr: false },
        });

        try {
          await server.listen();
          const status = await postWithCredentials(
            tcpAddressOf(server.httpServer?.address()),
            path,
          );

          expect({
            status,
            path: received.path,
            type: received.headers?.["content-type"],
          }).toStrictEqual({
            status: 200,
            path,
            type: "application/reports+json",
          });
          expect(
            Object.keys(received.headers ?? {}).filter((name) => credentialHeaders.has(name)),
          ).toStrictEqual([]);
        } finally {
          await server.close();
          collector.close();
        }
      },
    );

    // ZAP の 10055-6 の除外は CSP の完全一致なので、CSP を変えたら evidence も直す（ADR-030）。
    it("ZAP の alert filter の evidence は、配信する CSP と一致する", async () => {
      // DAST の preview は --mode test で .env.test を読み、テレメトリを有効にする。
      // .env.test の既定がこの前提から外れると、DAST の CSP が evidence と食い違い、除外が黙って効かなくなる。
      expect(readFileSync(new URL("../../../.env.test.example", import.meta.url), "utf8")).toMatch(
        /^FRONTEND_OTEL_ENABLED=true$/mu,
      );
      enableTelemetry();
      vi.stubEnv("OIDC_ISSUER_URI", "http://127.0.0.1:8081/realms/spring-modulith");
      const config = await resolveConfig({}, "build", "production");
      const contentSecurityPolicy = String(config.preview.headers?.["Content-Security-Policy"]);

      for (const file of ["passive.yaml", "active.yaml"]) {
        const zapPlan = readFileSync(
          new URL(`../../../docker/zap/${file}`, import.meta.url),
          "utf8",
        );
        expect(zapPlan).toContain(`evidence: "${contentSecurityPolicy}"`);
      }
    });

    it("/csp-report はバックエンドへ送らない", () => {
      expect("/csp-report").not.toMatch(new RegExp(backendProxyKey, "u"));
    });

    it("範囲外の OTEL_CSP_REPORT_HTTP_PORT を拒否する", async () => {
      vi.stubEnv("FRONTEND_OTEL_ENABLED", "false");
      vi.stubEnv("OTEL_CSP_REPORT_HTTP_PORT", "65536");

      await expect(
        createServer({ mode: "development", logLevel: "silent", server: { middlewareMode: true } }),
      ).rejects.toThrow("OTEL_CSP_REPORT_HTTP_PORT must be an integer between 1 and 65535: 65536");
    });
  });

  it("本番と preview の form-action では、self のほかに IdP のオリジンだけを許可する", async () => {
    vi.stubEnv("OIDC_ISSUER_URI", "http://localhost:18181/realms/x");
    const config = await resolveConfig({}, "build", "production");
    const contentSecurityPolicy = config.server.headers?.["Content-Security-Policy"];
    if (typeof contentSecurityPolicy !== "string") {
      throw new TypeError("Production CSP header not configured");
    }

    const formAction = contentSecurityPolicy
      .split(";")
      .map((directive) => directive.trim())
      .find((directive) => directive.startsWith("form-action"));
    expect(formAction).toBe("form-action 'self' http://localhost:18181");
    expect(config.preview.headers?.["Content-Security-Policy"]).toBe(contentSecurityPolicy);
  });

  // task e2e は並行する実行ごとに E2E_WEB_PORT で preview の port をずらす（#418）。
  describe("E2E の preview", () => {
    it("preview を固定したオリジンで、開発時と同じ proxy を付けて提供する", async () => {
      vi.stubEnv("SERVER_PORT", "19091");
      const config = await resolveConfig(
        { mode: "test" },
        "serve",
        "production",
        "production",
        true,
      );

      expect(config.preview.port).toBe(5173);
      expect(config.preview.strictPort).toBe(true);
      expect(config.preview.proxy?.[backendProxyKey]).toMatchObject({
        target: "http://localhost:19091",
        changeOrigin: false,
      });
    });

    // 予約した prefix は path の segment の境界で一致させ、/login-failed と /session-expired は SPA が返す（ADR-014）。
    it("/login と /login/** はバックエンドへ送り、/login-failed と /session-expired は送らない", () => {
      const backend = new RegExp(backendProxyKey, "u");

      expect("/login").toMatch(backend);
      expect("/login/oauth2/code/web").toMatch(backend);
      expect("/login-failed").not.toMatch(backend);
      expect("/session-expired").not.toMatch(backend);
    });

    it("E2E_WEB_PORT は preview の port だけを変え、開発サーバーは 5173 のままにする", async () => {
      vi.stubEnv("E2E_WEB_PORT", "21173");
      const config = await resolveConfig(
        { mode: "test" },
        "serve",
        "production",
        "production",
        true,
      );

      expect({
        previewPort: config.preview.port,
        previewStrictPort: config.preview.strictPort,
        serverPort: config.server.port,
        serverStrictPort: config.server.strictPort,
      }).toStrictEqual({
        previewPort: 21_173,
        previewStrictPort: true,
        serverPort: 5173,
        serverStrictPort: true,
      });
    });

    it.each(["invalid", "0", "65536"])("不正な E2E_WEB_PORT %s を拒否する", async (value) => {
      vi.stubEnv("E2E_WEB_PORT", value);

      await expect(
        resolveConfig(
          { mode: "test", logLevel: "silent" },
          "serve",
          "production",
          "production",
          true,
        ),
      ).rejects.toThrow(`E2E_WEB_PORT must be an integer between 1 and 65535: ${value}`);
    });
  });

  // 配信の約束（@frontend/delivery、ADR-148）を、開発サーバーと preview の振り分けが読む。
  describe("配信の約束", () => {
    it("開発サーバーと preview は、バックエンドへ振り分けるパスの prefix だけを proxy に使う", async () => {
      const server = await createDevelopmentServer();

      try {
        const config = await resolveConfig(
          { mode: "test" },
          "serve",
          "production",
          "production",
          true,
        );
        for (const proxy of [server.config.server.proxy, config.preview.proxy]) {
          const keys = Object.keys(proxy ?? {});
          expect(keys).toStrictEqual([backendProxyKey, "^/collect$", "^/csp-report$"]);
        }
      } finally {
        await server.close();
      }
    });

    // preview を既定の appType（spa）のままにすると、Vite の fallback が Accept で index.html を返し、拡張子の付いた存在しないファイルも 200 になる。
    it("preview だけ appType を mpa にして、Vite の fallback を配信の約束の条件に置き換える", async () => {
      const server = await createDevelopmentServer();

      try {
        const config = await resolveConfig(
          { mode: "test" },
          "serve",
          "production",
          "production",
          true,
        );

        expect({ development: server.config.appType, preview: config.appType }).toStrictEqual({
          development: "spa",
          preview: "mpa",
        });
      } finally {
        await server.close();
      }
    });

    // ZAP の alertFilter はバックエンドの JSON の応答だけを CSP の指摘から外す。バックエンドへ振り分けるパスと同じにする。
    it("ZAP の alert filter の url は、バックエンドへ振り分けるパスと一致する", () => {
      const prefixes = backendPrefixes.map((prefix) => prefix.slice(1)).join("|");

      for (const file of ["passive.yaml", "active.yaml"]) {
        const zapPlan = readFileSync(
          new URL(`../../../docker/zap/${file}`, import.meta.url),
          "utf8",
        );
        expect(zapPlan).toContain(`url: "^http://localhost:4173/(${prefixes})(/.*)?$"`);
      }
    });

    // 実際の preview を起動し、配信の約束どおりに応答することを確かめる。バックエンドは偽の受け口で置き換える。
    it("画面のパスに index.html を返し、バックエンドのパスを振り分け、ファイルの要求は 404 のままにする", async () => {
      vi.stubEnv("FRONTEND_OTEL_ENABLED", "false");
      const { address, stop } = await startPreviewWithBackend();
      // [method, path, status, body]。404 は本文が空である。
      const cases: [string, string, number, string][] = [
        ["GET", "/", 200, "spa"],
        ["GET", "/orders/123", 200, "spa"],
        ["GET", "/login-failed", 200, "spa"],
        ["GET", "/session-expired", 200, "spa"],
        ["HEAD", "/orders", 200, ""],
        ["GET", "/assets/app.js", 200, "asset"],
        ["GET", "/api/missing", 200, "backend"],
        ["GET", "/oauth2/authorization/web", 200, "backend"],
        ["GET", "/login/oauth2/code/web", 200, "backend"],
        ["POST", "/logout", 200, "backend"],
        ["GET", "/actuator/health/readiness", 200, "spa"],
        ["GET", "/v3/api-docs", 200, "spa"],
        ["GET", "/error", 200, "spa"],
        ["GET", "/assets/missing.js", 404, ""],
        ["GET", "/swagger-ui/index.html", 404, ""],
        ["POST", "/orders", 404, ""],
      ];

      try {
        const results = await Promise.all(
          cases.map(async ([method, pathname]) => {
            const { status, body } = await get(address, method, pathname);
            return [method, pathname, status, body];
          }),
        );

        expect(results).toStrictEqual(cases);
      } finally {
        await stop();
      }
    });
  });

  it.each(["invalid", "0x10", "65536"])("不正な SERVER_PORT %s を拒否する", async (value) => {
    vi.stubEnv("SERVER_PORT", value);

    // 設定の読み込み失敗を期待するテストなので、Vite が出す "failed to load config" のログを抑える。
    await expect(
      createServer({ mode: "development", logLevel: "silent", server: { middlewareMode: true } }),
    ).rejects.toThrow(`SERVER_PORT must be an integer between 1 and 65535: ${value}`);
  });

  // ローカルの .env と .env.test が結果を変えないよう、FRONTEND_OTEL_ENABLED は各テストで与える。
  describe("テレメトリ", () => {
    it("/collect だけを OTEL_FARO_HTTP_PORT の faro receiver へ転送する", async () => {
      vi.stubEnv("FRONTEND_OTEL_ENABLED", "false");
      vi.stubEnv("OTEL_FARO_HTTP_PORT", "19347");
      const server = await createDevelopmentServer();

      try {
        expect(server.config.server.proxy?.["^/collect$"]).toMatchObject({
          target: "http://localhost:19347",
          changeOrigin: false,
        });
      } finally {
        await server.close();
      }
    });

    it("/collect はバックエンドへ送らない", () => {
      expect("/collect").not.toMatch(new RegExp(backendProxyKey, "u"));
    });

    it("範囲外の OTEL_FARO_HTTP_PORT を拒否する", async () => {
      vi.stubEnv("FRONTEND_OTEL_ENABLED", "false");
      vi.stubEnv("OTEL_FARO_HTTP_PORT", "65536");

      await expect(
        createServer({ mode: "development", logLevel: "silent", server: { middlewareMode: true } }),
      ).rejects.toThrow("OTEL_FARO_HTTP_PORT must be an integer between 1 and 65535: 65536");
    });

    it("true と false 以外の FRONTEND_OTEL_ENABLED を拒否する", async () => {
      vi.stubEnv("FRONTEND_OTEL_ENABLED", "yes");

      await expect(
        createServer({ mode: "development", logLevel: "silent", server: { middlewareMode: true } }),
      ).rejects.toThrow("FRONTEND_OTEL_ENABLED must be true or false: yes");
    });

    it("有効なときは空のサービス名を拒否する", async () => {
      enableTelemetry();
      vi.stubEnv("FRONTEND_OTEL_SERVICE_NAME", "");

      await expect(
        createServer({ mode: "development", logLevel: "silent", server: { middlewareMode: true } }),
      ).rejects.toThrow("Telemetry app.name must not be empty when FRONTEND_OTEL_ENABLED=true");
    });

    it("FRONTEND_OTEL_ENABLED=false のときはテレメトリを無効として define する", async () => {
      vi.stubEnv("FRONTEND_OTEL_ENABLED", "false");
      const config = await resolveConfig({}, "build", "production");

      expect(config.define?.__TELEMETRY_ENABLED__).toBe("false");
    });

    it("有効なときは version.txt のアプリのバージョンを define する", async () => {
      enableTelemetry();
      const config = await resolveConfig({}, "build", "production");
      const app: unknown = JSON.parse(String(config.define?.__TELEMETRY_APP__));

      expect(config.define?.__TELEMETRY_ENABLED__).toBe("true");
      expect(app).toStrictEqual({
        name: "demo-web",
        namespace: "demo",
        version: readFileSync(new URL("../../../version.txt", import.meta.url), "utf8").trim(),
        environment: "test",
      });
    });
  });
});
