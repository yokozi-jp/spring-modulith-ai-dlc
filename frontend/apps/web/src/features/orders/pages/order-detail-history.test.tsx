/* @vitest-environment jsdom */

import {
  getFindOrderByIdMockHandler,
  getListOrdersMockHandler,
} from "@frontend/api/mocks/ordering/ordering.msw";
import { getListPaymentsMockHandler } from "@frontend/api/mocks/payment/payment.msw";
import { getListProductsMockHandler } from "@frontend/api/mocks/product/product.msw";
import type { RegisteredRouter } from "@tanstack/react-router";
import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { stubCsrfCookie } from "@/testing/csrf-cookie";
import { server } from "@/testing/msw";
import {
  draftOrder,
  noContent,
  notebookId,
  orderId,
  products,
  serveUpdate,
} from "@/testing/orders";
import { renderRoute } from "@/testing/render-route";

const otherOrderId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const otherOrder = draftOrder({
  orderId: otherOrderId,
  customerOrderCode: "C-002",
  lockNo: 7,
  lines: [{ lineNumber: 1, productId: notebookId, quantity: 5, unitPrice: 300, amount: 1500 }],
});

/** 一覧を経て orderId の詳細を開き、履歴で 2 つ前の otherOrderId の詳細へ戻る。 */
const visitOrderAndGoBack = async (router: RegisteredRouter): Promise<void> => {
  await router.navigate({ to: "/orders" });
  await router.navigate({ to: "/orders/$orderId", params: { orderId } });
  await screen.findByRole("heading", { level: 1, name: "注文 C-001" });
  router.history.go(-2);
  await screen.findByRole("heading", { level: 1, name: "注文 C-002" });
};

describe("注文の詳細の画面の履歴", () => {
  beforeEach(() => {
    stubCsrfCookie();
    server.use(
      getListProductsMockHandler(products),
      getFindOrderByIdMockHandler(({ params }) =>
        params.orderId === otherOrderId ? otherOrder : draftOrder(),
      ),
      getListPaymentsMockHandler({ items: [] }),
      getListOrdersMockHandler({ items: [] }),
    );
  });

  it("履歴で別の注文の詳細へ戻ると、その注文の明細と lockNo を表示して送る", async () => {
    const bodies = serveUpdate("put", "lines", noContent);
    const { router, user } = await renderRoute(`/orders/${otherOrderId}`);
    await screen.findByRole("heading", { level: 1, name: "注文 C-002" });

    await visitOrderAndGoBack(router);

    expect(screen.getByLabelText("数量")).toHaveProperty("value", "5");
    await user.click(screen.getByRole("button", { name: "明細を保存する" }));
    await waitFor(() => {
      expect(bodies).toHaveLength(1);
    });
    expect(bodies).toStrictEqual([{ lines: [{ productId: notebookId, quantity: 5 }], lockNo: 7 }]);
  });
});
