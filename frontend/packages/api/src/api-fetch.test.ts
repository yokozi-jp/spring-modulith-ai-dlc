// oxlint-disable max-lines -- apiFetch の応答、CSRF の header、401 の遷移、再試行の判定を 1 つの module の test に集めるため、行数で分割しない。
import { readFileSync } from "node:fs";

import { http, HttpResponse } from "msw";
import type { JsonBodyType } from "msw";
import { describe, expect, it, vi } from "vite-plus/test";

import { ApiProblemError } from "./api-error";
import { apiFetch } from "./api-fetch";
import { server } from "./testing/msw";

// Node の fetch は相対 URL を解決しないため、絶対 URL にする。
const baseUrl = "http://localhost";

// Node には document がないため、Cookie のない document を置く。
const prepareApiFetch = (): void => {
  vi.stubGlobal("location", { href: `${baseUrl}/`, origin: baseUrl });
  vi.stubGlobal("document", { cookie: "" });
};

const prepareCsrfHeader = (): ((
  init: RequestInit,
  origin?: string,
) => Promise<Headers | undefined>) => {
  prepareApiFetch();
  const received: Headers[] = [];
  server.use(
    // 別の origin への要求も受けるよう、origin を問わない path にする。
    http.all("*/api/echo", ({ request }) => {
      received.push(request.headers);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return async (init, origin = baseUrl) => {
    await apiFetch(`${origin}/api/echo`, init);
    return received.at(-1);
  };
};

const fetchError = async (path: string): Promise<unknown> => {
  try {
    await apiFetch(`${baseUrl}${path}`, {});
  } catch (error) {
    return error;
  }
  throw new Error("apiFetch did not throw");
};

const csrfTokenInvalidType = "/problems/csrf-token-invalid";
const csrfProblem = { type: csrfTokenInvalidType, title: "Invalid", status: 403 };
const permissionProblem = { type: "about:blank", title: "Forbidden", status: 403 };

const forbidden = (problem: object): HttpResponse<JsonBodyType> =>
  HttpResponse.json(problem, {
    status: 403,
    headers: { "Content-Type": "application/problem+json" },
  });

const post = async (): Promise<unknown> => {
  try {
    return await apiFetch(`${baseUrl}/api/items`, { method: "POST", body: "{}" });
  } catch (error) {
    return error;
  }
};

// 古い Cookie を置き、応答を順に返す handler を登録して、受けた X-XSRF-TOKEN を溜める配列を返す。
// 応答の Set-Cookie と同じく、403 を返すたびにブラウザの Cookie を新しい値にする。
// rotateCookie を false にすると、Cookie がある不一致の枝のように、403 でも Cookie を変えない。
const prepareCsrfRetry = (
  responses: (() => Response)[],
  rotateCookie = true,
): (string | undefined)[] => {
  prepareApiFetch();
  vi.stubGlobal("document", { cookie: "__Host-XSRF-TOKEN=stale" });
  const tokens: (string | undefined)[] = [];
  server.use(
    http.post(`${baseUrl}/api/items`, ({ request }) => {
      tokens.push(request.headers.get("X-XSRF-TOKEN") ?? undefined);
      if (rotateCookie) {
        vi.stubGlobal("document", { cookie: `__Host-XSRF-TOKEN=fresh${tokens.length}` });
      }
      const respond = responses[tokens.length - 1];
      return respond === undefined ? new HttpResponse(undefined, { status: 500 }) : respond();
    }),
  );
  return tokens;
};

describe("api-fetch", () => {
  describe("apiFetch", () => {
    it("2xx の JSON を data、status、headers で返す", async () => {
      prepareApiFetch();
      server.use(http.get(`${baseUrl}/api/items`, () => HttpResponse.json({ id: 1 })));

      const response = await apiFetch<{ data: unknown; status: number; headers: Headers }>(
        `${baseUrl}/api/items`,
        {},
      );

      expect(response.data).toStrictEqual({ id: 1 });
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("application/json");
    });

    it("204 で data を undefined にする", async () => {
      prepareApiFetch();
      server.use(
        http.delete(`${baseUrl}/api/items/1`, () => new HttpResponse(undefined, { status: 204 })),
      );

      const response = await apiFetch<{ data: unknown; status: number }>(`${baseUrl}/api/items/1`, {
        method: "DELETE",
      });

      expect(response.data).toBeUndefined();
      expect(response.status).toBe(204);
    });

    it("本文が空の 201 で data を undefined にし、Location を読める", async () => {
      prepareApiFetch();
      // body が null の応答は空の stream の経路を通らないため、空文字列で作る。
      server.use(
        http.post(
          `${baseUrl}/api/items`,
          () => new HttpResponse("", { status: 201, headers: { Location: "/api/x/1" } }),
        ),
      );

      const response = await apiFetch<{ data: unknown; status: number; headers: Headers }>(
        `${baseUrl}/api/items`,
        { method: "POST" },
      );

      expect(response.data).toBeUndefined();
      expect(response.status).toBe(201);
      expect(response.headers.get("Location")).toBe("/api/x/1");
    });

    it("problem+json の 4xx を problem 付きの ApiProblemError にする", async () => {
      prepareApiFetch();
      const problem = { type: "/problems/validation-error", title: "Invalid", status: 400 };
      server.use(
        http.get(`${baseUrl}/api/items`, () =>
          HttpResponse.json(problem, {
            status: 400,
            headers: { "Content-Type": "application/problem+json" },
          }),
        ),
      );

      const error = await fetchError("/api/items");

      expect(error).toBeInstanceOf(ApiProblemError);
      expect(error).toMatchObject({ status: 400, problem });
    });

    it("problem+json 以外の本文では problem を undefined にする", async () => {
      prepareApiFetch();
      server.use(
        http.get(
          `${baseUrl}/api/items`,
          () =>
            new HttpResponse("<html>Bad Gateway</html>", {
              status: 502,
              headers: { "Content-Type": "text/html" },
            }),
        ),
      );

      const error = await fetchError("/api/items");

      expect(error).toBeInstanceOf(ApiProblemError);
      expect(error).toMatchObject({ status: 502, problem: undefined });
    });

    it("壊れた problem+json では problem を undefined にする", async () => {
      prepareApiFetch();
      server.use(
        http.get(
          `${baseUrl}/api/items`,
          () =>
            new HttpResponse("{", {
              status: 500,
              headers: { "Content-Type": "application/problem+json" },
            }),
        ),
      );

      const error = await fetchError("/api/items");

      expect(error).toBeInstanceOf(ApiProblemError);
      expect(error).toMatchObject({ status: 500, problem: undefined });
    });
  });

  describe("CSRF の header", () => {
    const cookieValue = "0b1e5c1a-4f0e-4c55-9d8e-2f1a3b4c5d6e";

    it.each(["POST", "PUT", "PATCH", "DELETE", "post", "patch"])(
      "%s に Cookie と同じ値の X-XSRF-TOKEN を付ける",
      async (method) => {
        const send = prepareCsrfHeader();
        vi.stubGlobal("document", { cookie: `other=1; __Host-XSRF-TOKEN=${cookieValue}` });

        const headers = await send({ method });

        expect(headers?.get("X-XSRF-TOKEN")).toBe(cookieValue);
      },
    );

    it.each([{ method: "GET" }, { method: "HEAD" }, {}])("%j には付けない", async (init) => {
      const send = prepareCsrfHeader();
      vi.stubGlobal("document", { cookie: `__Host-XSRF-TOKEN=${cookieValue}` });

      const headers = await send(init);

      expect(headers?.has("X-XSRF-TOKEN")).toBeFalsy();
    });

    it.each(["other=1", "__Host-XSRF-TOKEN="])(
      "Cookie が %j のときは付けずに送る",
      async (cookie) => {
        const send = prepareCsrfHeader();
        vi.stubGlobal("document", { cookie });

        const headers = await send({ method: "POST" });

        expect(headers?.has("X-XSRF-TOKEN")).toBeFalsy();
      },
    );

    it("別の origin への POST には付けない", async () => {
      const send = prepareCsrfHeader();
      vi.stubGlobal("document", { cookie: `__Host-XSRF-TOKEN=${cookieValue}` });

      const headers = await send({ method: "POST" }, "http://other.example");

      expect(headers?.has("X-XSRF-TOKEN")).toBeFalsy();
    });

    it("生成コードが渡す plain object の header を保つ", async () => {
      const send = prepareCsrfHeader();
      vi.stubGlobal("document", { cookie: `__Host-XSRF-TOKEN=${cookieValue}` });

      const headers = await send({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });

      expect(headers?.get("Content-Type")).toBe("application/json");
      expect(headers?.get("X-XSRF-TOKEN")).toBe(cookieValue);
    });
  });

  describe("CSRF の 403 の再試行", () => {
    it("CSRF の 403 を Cookie を読み直して 1 回だけ再送し、成功を返す", async () => {
      const tokens = prepareCsrfRetry([
        () => forbidden(csrfProblem),
        () => new HttpResponse(undefined, { status: 204 }),
      ]);

      const result = await post();

      expect(result).toMatchObject({ status: 204 });
      expect(tokens).toStrictEqual(["stale", "fresh1"]);
    });

    it("CSRF の 403 が続くと 2 回で止め、2 回目の ApiProblemError を投げる", async () => {
      const tokens = prepareCsrfRetry([
        () => forbidden(csrfProblem),
        () => forbidden(csrfProblem),
        () => forbidden(csrfProblem),
      ]);

      const error = await post();

      expect(error).toBeInstanceOf(ApiProblemError);
      expect(error).toMatchObject({ status: 403, problem: csrfProblem });
      expect(tokens).toHaveLength(2);
    });

    it("403 でも Cookie が変わらない不一致は、同じ token で 1 回だけ再送し、2 回目の 403 で終わる", async () => {
      const tokens = prepareCsrfRetry(
        [() => forbidden(csrfProblem), () => forbidden(csrfProblem)],
        false,
      );

      const error = await post();

      expect(error).toBeInstanceOf(ApiProblemError);
      expect(error).toMatchObject({ status: 403, problem: csrfProblem });
      expect(tokens).toStrictEqual(["stale", "stale"]);
    });

    it("再送の発火条件の type は、コミット済みの OpenAPI 契約にある", () => {
      // 契約の type と食い違うと再送が静かに止まる。上の再送のテストは、同じ定数で本体の発火を確かめている。
      const contract = readFileSync(
        new URL("../../../../openapi/openapi.yaml", import.meta.url),
        "utf8",
      );

      expect(contract).toContain(csrfTokenInvalidType);
    });

    it("権限不足の 403 は再送せず、problem をそのまま ApiProblemError にする", async () => {
      const tokens = prepareCsrfRetry([() => forbidden(permissionProblem)]);

      const error = await post();

      expect(error).toBeInstanceOf(ApiProblemError);
      expect(error).toMatchObject({ status: 403, problem: permissionProblem });
      expect(tokens).toHaveLength(1);
    });

    it.each([
      ["problem+json 以外", () => new HttpResponse("denied", { status: 403 })],
      [
        "壊れた problem+json",
        () =>
          new HttpResponse("{", {
            status: 403,
            headers: { "Content-Type": "application/problem+json" },
          }),
      ],
    ])("%s の 403 は再送しない", async (_name, response) => {
      const tokens = prepareCsrfRetry([response]);

      const error = await post();

      expect(error).toMatchObject({ status: 403, problem: undefined });
      expect(tokens).toHaveLength(1);
    });
  });

  describe("画面が見ているテナントの header", () => {
    const tradingTenantId = "44444444-4444-4444-8444-444444444444";
    const goodsTenantId = "55555555-5555-4555-8555-555555555555";

    // 覚えた ID は module に残るので、テストごとに module を読み直し、まだ何も覚えていない文書から始める。
    const prepareExpectedTenant = async (): Promise<{
      pin: (tenantId: string) => void;
      send: (url?: string, init?: RequestInit) => Promise<string | null | undefined>;
    }> => {
      vi.resetModules();
      const [fresh, { pinExpectedTenant }] = await Promise.all([
        import("./api-fetch"),
        import("./expected-tenant"),
      ]);
      prepareApiFetch();
      const received: Headers[] = [];
      server.use(
        // 別の origin と /api/ でない path の要求も受けるよう、origin と前方を問わない path にする。
        http.all("*/echo", ({ request }) => {
          received.push(request.headers);
          return new HttpResponse(null, { status: 204 });
        }),
      );
      return {
        pin: pinExpectedTenant,
        send: async (url = `${baseUrl}/api/echo`, init = {}) => {
          await fresh.apiFetch(url, init);
          return received.at(-1)?.get("X-Expected-Tenant-Id");
        },
      };
    };

    it("テナントの ID を覚える前の要求には付けない", async () => {
      const { send } = await prepareExpectedTenant();

      await expect(send()).resolves.toBeNull();
    });

    it.each(["GET", "POST", "DELETE"])(
      "覚えた後は、同一 origin の /api/ への %s に、覚えた ID を付ける",
      async (method) => {
        const { pin, send } = await prepareExpectedTenant();
        pin(tradingTenantId);

        await expect(send(`${baseUrl}/api/echo`, { method })).resolves.toBe(tradingTenantId);
      },
    );

    it.each([
      ["別の origin の /api/", "http://other.example/api/echo"],
      ["同一 origin の /api/ でない path", `${baseUrl}/echo`],
    ])("%s には付けない", async (_name, url) => {
      const { pin, send } = await prepareExpectedTenant();
      pin(tradingTenantId);

      await expect(send(url, { method: "POST" })).resolves.toBeNull();
    });

    it("最初に覚えた ID を保ち、後から渡された別のテナントの ID で書き換えない", async () => {
      const { pin, send } = await prepareExpectedTenant();
      pin(tradingTenantId);
      pin(goodsTenantId);

      await expect(send()).resolves.toBe(tradingTenantId);
    });
  });
});
