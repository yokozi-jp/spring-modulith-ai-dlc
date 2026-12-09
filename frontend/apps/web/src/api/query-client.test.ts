// oxlint-disable max-lines -- createQueryClient の再試行、401 とテナントの不一致の遷移、mutation の後の無効化を 1 つの設定の test に集めるため、行数で分割しない。
import { ApiProblemError } from "@frontend/api/api-error";
import { apiFetch } from "@frontend/api/api-fetch";
import { idempotencyKeyHeaders } from "@frontend/api/idempotency-key";
import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import type { JsonBodyType } from "msw";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import type { Mock } from "vite-plus/test";

import { createGate } from "@/testing/gate";
import { recordKeysAndRespond } from "@/testing/idempotency-keys";
import { server } from "@/testing/msw";
import { problemResponse } from "@/testing/problem-response";
import { createTestQueryClient } from "@/testing/query-client";

// Node の fetch は相対 URL を解決しないため、絶対 URL にする。
const itemsUrl = "http://localhost/api/items";
const conflict = {
  type: "/problems/version-conflict",
  title: "Updated by another request",
  status: 409,
};

const respondToUpdate = (status: 204 | 409): HttpResponse<JsonBodyType> => {
  if (status === 409) {
    return HttpResponse.json(conflict, {
      status,
      headers: { "Content-Type": "application/problem+json" },
    });
  }
  return new HttpResponse(null, { status });
};

/** 送った要求の Idempotency-Key を記録し、responses を順に返す（最後の応答を繰り返す）。 */
const serveUpdates = (...responses: (() => Response)[]): (string | null)[] => {
  const { keys, resolver } = recordKeysAndRespond(...responses);
  server.use(http.post(itemsUrl, resolver));
  return keys;
};

const problem =
  (status: number, type: string): (() => HttpResponse<JsonBodyType>) =>
  () =>
    problemResponse(status, "problem", { type });

/** 生成の mutation と同じく、変数の headers を送る mutation を 1 回の操作として送る。 */
const mutateWithKey = (): Promise<{ status: number }> => {
  const mutation = new MutationObserver(createTestQueryClient(), {
    mutationFn: ({ headers }: { headers: Record<string, string> }) =>
      apiFetch<{ status: number }>(itemsUrl, { method: "POST", headers }),
  });
  return mutation.mutate({ headers: idempotencyKeyHeaders() });
};

/** 最初の GET はすぐ返し、2 回目以降の GET（再取得）は release を呼ぶまで返さない。 */
const serveItemsHoldingRefetch = (
  status: 204 | 409,
): { release: () => void; fetchCount: () => number } => {
  const refetch = createGate();
  let fetchCount = 0;
  server.use(
    http.get(itemsUrl, async () => {
      fetchCount += 1;
      if (fetchCount > 1) {
        await refetch.promise;
      }
      return HttpResponse.json({ fetchCount });
    }),
    http.post(itemsUrl, () => respondToUpdate(status)),
  );
  return { release: refetch.release, fetchCount: () => fetchCount };
};

/** 描画中の query を QueryObserver で作り、mutation を送って再取得が始まるまで待つ。 */
// oxlint-disable-next-line typescript/explicit-function-return-type -- QueryObserver と MutationObserver の型引数が多く書き下せない。
const mutateWhileRefetchIsHeld = async (status: 204 | 409) => {
  const items = serveItemsHoldingRefetch(status);
  const queryClient = createTestQueryClient();
  const query = new QueryObserver(queryClient, {
    queryKey: ["items"],
    queryFn: () => apiFetch<{ data: unknown }>(itemsUrl, {}),
  });
  onTestFinished(query.subscribe(vi.fn<() => void>()));
  await expect.poll(() => query.getCurrentResult().isSuccess).toBe(true);
  const mutation = new MutationObserver(queryClient, {
    mutationFn: () => apiFetch<{ status: number }>(itemsUrl, { method: "POST" }),
  });
  const result = mutation.mutate();
  await expect.poll(() => items.fetchCount()).toBe(2);
  return { query, mutation, result, release: items.release };
};

const okUrl = "http://localhost/api/ok";

const unauthorized = (): HttpResponse<JsonBodyType> =>
  HttpResponse.json(
    { type: "about:blank", title: "Unauthorized", status: 401 },
    { status: 401, headers: { "Content-Type": "application/problem+json" } },
  );

const serveUnauthorizedItems = (): void => {
  server.use(
    http.get(okUrl, () => HttpResponse.json({ ok: true })),
    http.post(okUrl, () => new HttpResponse(null, { status: 204 })),
    http.get(itemsUrl, unauthorized),
    http.post(itemsUrl, unauthorized),
  );
};

const send = (
  queryClient: QueryClient,
  kind: "query" | "mutation",
  url: string,
): Promise<unknown> => {
  if (kind === "query") {
    return queryClient.query({ queryKey: [url], queryFn: () => apiFetch(url, {}) });
  }
  return new MutationObserver(queryClient, {
    mutationFn: () => apiFetch(url, { method: "POST" }),
  }).mutate();
};

const prepareBrowserGlobals = (): { assign: Mock<(url: string) => void> } => {
  const assign = vi.fn<(url: string) => void>();
  // POST の apiFetch が CSRF の Cookie を読むため、Node に document を置く。
  vi.stubGlobal("document", { cookie: "" });
  // apiFetch が送信先の origin を location と比べるため、Node に location を置く。
  vi.stubGlobal("location", { href: "http://localhost/", origin: "http://localhost", assign });
  // ログインへの遷移の 30 秒の抑止は sessionStorage に記録するので、テストごとに空の storage にする。
  const items = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
  return { assign };
};

describe("createQueryClient", () => {
  it("mutation の成功の後に描画中の query を取り直し、終わるまで pending を保つ", async () => {
    prepareBrowserGlobals();
    const { query, mutation, result, release } = await mutateWhileRefetchIsHeld(204);

    expect(mutation.getCurrentResult().isPending).toBe(true);
    release();

    await expect(result).resolves.toMatchObject({ status: 204 });
    expect(mutation.getCurrentResult().isPending).toBeFalsy();
    expect(query.getCurrentResult().data).toMatchObject({ data: { fetchCount: 2 } });
  });

  it("mutation の 409 の後にも描画中の query を取り直し、終わるまで pending を保つ", async () => {
    prepareBrowserGlobals();
    const { query, mutation, result, release } = await mutateWhileRefetchIsHeld(409);

    expect(mutation.getCurrentResult().isPending).toBe(true);
    release();

    await expect(result).rejects.toBeInstanceOf(ApiProblemError);
    await expect(result).rejects.toMatchObject({ status: 409, problem: conflict });
    expect(mutation.getCurrentResult().isPending).toBeFalsy();
    expect(query.getCurrentResult().data).toMatchObject({ data: { fetchCount: 2 } });
  });

  it.each(["query", "mutation"] as const)(
    "API の成功の前の %s の 401 では、ログインへ遷移する",
    async (failing) => {
      const { assign } = prepareBrowserGlobals();
      serveUnauthorizedItems();

      // mutation は、描画中の query の再取得に頼らず、mutation の失敗だけで遷移する。
      await expect(send(createTestQueryClient(), failing, itemsUrl)).rejects.toMatchObject({
        status: 401,
      });

      expect(assign).toHaveBeenCalledExactlyOnceWith("/oauth2/authorization/web");
    },
  );

  it.each([
    ["query", "query"],
    ["query", "mutation"],
    ["mutation", "query"],
    ["mutation", "mutation"],
  ] as const)(
    "%s の成功の後の %s の 401 では、ログインではなく有効期限切れの画面へ遷移する",
    async (succeeding, failing) => {
      const { assign } = prepareBrowserGlobals();
      serveUnauthorizedItems();
      const queryClient = createTestQueryClient();
      await send(queryClient, succeeding, okUrl);

      await expect(send(queryClient, failing, itemsUrl)).rejects.toMatchObject({ status: 401 });

      expect(assign).toHaveBeenCalledExactlyOnceWith("/session-expired");
    },
  );

  it("mutation の 503 の後、同じ Idempotency-Key で再試行し、204 で成功する", async () => {
    prepareBrowserGlobals();
    const keys = serveUpdates(problem(503, "about:blank"), () => respondToUpdate(204));

    await expect(mutateWithKey()).resolves.toMatchObject({ status: 204 });

    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[0]).toMatch(/^"[0-9a-f-]{36}"$/u);
  });

  it("mutation の処理中の 409 は同じ Idempotency-Key で再試行し、通信の失敗も再試行する", async () => {
    prepareBrowserGlobals();
    const keys = serveUpdates(
      problem(409, "/problems/idempotency-key-in-progress"),
      () => HttpResponse.error(),
      () => respondToUpdate(204),
    );

    await expect(mutateWithKey()).resolves.toMatchObject({ status: 204 });

    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });

  it("mutation の 503 が続くと、3 回の再試行の後に失敗する", async () => {
    prepareBrowserGlobals();
    const keys = serveUpdates(problem(503, "about:blank"));

    await expect(mutateWithKey()).rejects.toMatchObject({ status: 503 });

    expect(keys).toHaveLength(4);
  });

  it.each([
    ["版の競合の 409", 409, "/problems/version-conflict"],
    ["業務の規則の 422", 422, "/problems/tenancy/last-admin"],
    ["ペイロードの不一致の 400", 400, "/problems/idempotency-key-payload-mismatch"],
  ])("mutation の %s は再試行しない", async (_name, status, type) => {
    prepareBrowserGlobals();
    const keys = serveUpdates(problem(status, type));

    await expect(mutateWithKey()).rejects.toMatchObject({ status, problem: { type } });

    expect(keys).toHaveLength(1);
  });
});

describe("createQueryClient の query の再取得の失敗", () => {
  it.each([
    ["403 なら、取得済みの data を消す", 403, undefined],
    ["403 以外の失敗なら、取得済みの data を残す", 500, { cached: true }],
  ] as const)("query の再取得の %s", async (_name, status, data) => {
    prepareBrowserGlobals();
    server.use(http.get(itemsUrl, problem(status, "about:blank")));
    const queryClient = createTestQueryClient();
    queryClient.setQueryData([itemsUrl], { cached: true });

    await expect(
      queryClient.query({ queryKey: [itemsUrl], queryFn: () => apiFetch(itemsUrl, {}) }),
    ).rejects.toMatchObject({ status });

    expect(queryClient.getQueryData([itemsUrl])).toStrictEqual(data);
  });
});

/** テナントの選択と同じく、switchesTenant の meta を付けて再試行しない mutation を、PUT で送る。 */
const switchTenant = (queryClient: QueryClient): Promise<unknown> =>
  new MutationObserver(queryClient, {
    mutationFn: () => apiFetch(itemsUrl, { method: "PUT" }),
    retry: false,
    meta: { switchesTenant: true },
  }).mutate();

const tenantMismatch = problem(403, "/problems/tenant-mismatch");

describe("createQueryClient のテナントの不一致", () => {
  it.each(["query", "mutation"] as const)(
    "%s の不一致の 403 では、API を呼ばない /tenant-changed へ移る",
    async (failing) => {
      const { assign } = prepareBrowserGlobals();
      server.use(http.get(itemsUrl, tenantMismatch), http.post(itemsUrl, tenantMismatch));

      await expect(send(createTestQueryClient(), failing, itemsUrl)).rejects.toMatchObject({
        status: 403,
      });

      expect(assign).toHaveBeenCalledExactlyOnceWith("/tenant-changed");
    },
  );

  it.each([
    ["権限不足", "about:blank"],
    ["テナントを選ぶ前", "/problems/tenant-not-selected"],
  ])("%s の 403 では移らない", async (_name, type) => {
    const { assign } = prepareBrowserGlobals();
    server.use(http.get(itemsUrl, problem(403, type)));

    await expect(send(createTestQueryClient(), "query", itemsUrl)).rejects.toMatchObject({
      status: 403,
    });

    expect(assign).not.toHaveBeenCalled();
  });
});

describe("createQueryClient のテナントの選び直し", () => {
  it.each([
    ["成功の後は、描画中の query を取り直さない", 204, 1],
    ["失敗の後は、描画中の query を取り直す", 409, 2],
  ] as const)("switchesTenant の mutation の%s", async (_name, status, fetches) => {
    prepareBrowserGlobals();
    let fetchCount = 0;
    server.use(
      http.get(itemsUrl, () => {
        fetchCount += 1;
        return HttpResponse.json({ fetchCount });
      }),
      http.put(itemsUrl, () => respondToUpdate(status)),
    );
    const queryClient = createTestQueryClient();
    const query = new QueryObserver(queryClient, {
      queryKey: ["items"],
      queryFn: () => apiFetch<{ data: unknown }>(itemsUrl, {}),
    });
    onTestFinished(query.subscribe(vi.fn<() => void>()));
    await expect.poll(() => query.getCurrentResult().isSuccess).toBe(true);

    await switchTenant(queryClient).catch(() => {
      // 409 の失敗は、取り直したかだけを確かめる。
    });

    expect(fetchCount).toBe(fetches);
  });

  it("選び直している間と成功の後は、前のテナントの ID を添えた要求が不一致の 403 になっても、/tenant-changed へ移らない", async () => {
    const { assign } = prepareBrowserGlobals();
    const selection = createGate();
    server.use(
      http.get(itemsUrl, tenantMismatch),
      http.put(itemsUrl, async () => {
        await selection.promise;
        return respondToUpdate(204);
      }),
    );
    const queryClient = createTestQueryClient();
    const switching = switchTenant(queryClient);

    await expect(send(queryClient, "query", itemsUrl)).rejects.toMatchObject({ status: 403 });
    selection.release();
    await switching;
    await expect(send(queryClient, "query", itemsUrl)).rejects.toMatchObject({ status: 403 });

    expect(assign).not.toHaveBeenCalled();
  });

  it("選び直しが失敗した後は、不一致の 403 で /tenant-changed へ移る", async () => {
    const { assign } = prepareBrowserGlobals();
    server.use(http.get(itemsUrl, tenantMismatch), http.put(itemsUrl, problem(503, "about:blank")));
    const queryClient = createTestQueryClient();

    await expect(switchTenant(queryClient)).rejects.toMatchObject({ status: 503 });
    await expect(send(queryClient, "query", itemsUrl)).rejects.toMatchObject({ status: 403 });

    expect(assign).toHaveBeenCalledExactlyOnceWith("/tenant-changed");
  });
});
