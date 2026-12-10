import { apiFetch } from "@frontend/api/api-fetch";
import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import { server } from "@/testing/msw";
import { createTestQueryClient } from "@/testing/query-client";

// query-client.test.ts が max-lines に当たるため、遷移を始めた後の取り直しの検査を別のファイルに置く。
const itemsUrl = "http://localhost/api/items";

const serveItems = (): { fetchCount: () => number } => {
  let fetchCount = 0;
  server.use(
    http.get(itemsUrl, () => {
      fetchCount += 1;
      return HttpResponse.json({ fetchCount });
    }),
    http.post(itemsUrl, () =>
      HttpResponse.json(
        { type: "about:blank", title: "Unauthorized", status: 401 },
        { status: 401, headers: { "Content-Type": "application/problem+json" } },
      ),
    ),
  );
  return { fetchCount: () => fetchCount };
};

describe("createQueryClient の 401", () => {
  it("mutation の 401 で遷移を始めたら、描画中の query を取り直さない", async () => {
    vi.stubGlobal("document", { cookie: "" });
    vi.stubGlobal("location", {
      href: "http://localhost/",
      origin: "http://localhost",
      assign: vi.fn<(url: string) => void>(),
    });
    const items = serveItems();
    const queryClient = createTestQueryClient();
    const query = new QueryObserver(queryClient, {
      queryKey: ["items"],
      queryFn: () => apiFetch<{ data: unknown }>(itemsUrl, {}),
    });
    onTestFinished(query.subscribe(vi.fn<() => void>()));
    await expect.poll(() => query.getCurrentResult().isSuccess).toBe(true);
    const mutation = new MutationObserver(queryClient, {
      mutationFn: () => apiFetch(itemsUrl, { method: "POST" }),
    });

    await expect(mutation.mutate()).rejects.toMatchObject({ status: 401 });

    expect(items.fetchCount()).toBe(1);
  });
});
