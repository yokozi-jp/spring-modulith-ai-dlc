/* @vitest-environment jsdom */

import { getListOrdersMockHandler } from "@frontend/api/mocks/ordering/ordering.msw";
import type { OrderSummaryResponse } from "@frontend/api/models";
import { act, screen, waitFor, within } from "@testing-library/react";
import { http } from "msw";
import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { server } from "@/testing/msw";
import { orderId, orderSummary } from "@/testing/order-fixtures";
import { problemResponse } from "@/testing/problem-response";
import { renderRoute } from "@/testing/render-route";

/** 一覧の要求の status を記録する。status がない要求は "(all)" とする。 */
const serveOrders = (items: OrderSummaryResponse[] = [orderSummary()]): string[] => {
  const statuses: string[] = [];
  server.use(
    getListOrdersMockHandler(({ request }) => {
      statuses.push(new URL(request.url).searchParams.get("status") ?? "(all)");
      return { items };
    }),
  );
  return statuses;
};

const rowsOf = async (items: OrderSummaryResponse[]): Promise<HTMLElement[]> => {
  serveOrders(items);
  await renderRoute("/orders");
  return within(await screen.findByRole("table")).getAllByRole("row");
};

const currentOf = (name: string): string | null =>
  screen.getByRole("link", { name }).getAttribute("aria-current");

describe("注文の一覧の画面", () => {
  it("一覧の行に客先注文番号、状態、合計金額、詳細へのリンクを出す", async () => {
    const summary = orderSummary({ lockNo: 2 });
    expectTypeOf(summary.lockNo).toEqualTypeOf<number>();

    const [, row] = await rowsOf([summary]);

    expect(row?.textContent).toContain("C-001");
    expect(row?.textContent).toContain("下書き");
    expect(row?.textContent).toMatch(/240/u);
    expect(screen.getByRole("link", { name: "C-001 の詳細" }).getAttribute("href")).toBe(
      `/orders/${orderId}`,
    );
  });

  it("対応にない状態はコード値を出す", async () => {
    const [, row] = await rowsOf([orderSummary({ customerOrderCode: "C-002", status: "PAID" })]);

    expect(row?.textContent).toContain("PAID");
  });

  it("keyboard で状態のリンクを選ぶと、その状態で絞り込んだ要求を送り、選択中を示す", async () => {
    const statuses = serveOrders();
    const { user } = await renderRoute("/orders");
    const all = await screen.findByRole("link", { name: "すべて" });
    all.focus();

    await user.tab();
    expect(screen.getByRole("link", { name: "下書き" })).toHaveFocus();
    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(currentOf("下書き")).toBe("page");
    });
    expect(statuses).toContain("DRAFT");
    expect(currentOf("すべて")).toBeNull();
  });

  it("不正な status は捨てて全件を表示する", async () => {
    const statuses = serveOrders();

    await renderRoute("/orders?status=BOGUS");

    await expect(screen.findByRole("table")).resolves.toBeTruthy();
    expect(statuses).toStrictEqual(["(all)"]);
    expect(currentOf("すべて")).toBe("page");
  });

  it("0 件なら空の状態の文言と作成へのリンクを出す", async () => {
    server.use(getListOrdersMockHandler({ items: [] }));

    await renderRoute("/orders", { locale: "en" });

    await expect(screen.findByText("No matching orders.")).resolves.toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("link", { name: "Create an order" }).getAttribute("href")).toBe(
      "/orders/new",
    );
  });
});

describe("注文の一覧を表示した後の再取得の失敗", () => {
  it("一覧の再取得が 403 になったら、取得済みの一覧を消して権限がない画面を出す", async () => {
    serveOrders([orderSummary({ customerOrderCode: "C-403" })]);
    const { queryClient } = await renderRoute("/orders");
    await screen.findByText("C-403");

    // テナントの layout の取得は成功させ、一覧だけを 403 にする。
    server.use(http.get("*/api/v1/orders", () => problemResponse(403, "アクセス権限がありません")));
    // oxlint-disable-next-line no-restricted-properties -- 一覧の画面に mutation がないため、mutation の後の無効化（src/api/query-client.ts の onSettled）を直接起こす。
    await act(() => queryClient.invalidateQueries());

    await expect(
      screen.findByRole("heading", { level: 1, name: "権限がありません" }),
    ).resolves.toBeTruthy();
    expect(screen.queryByText("C-403")).toBeNull();
  });
});
