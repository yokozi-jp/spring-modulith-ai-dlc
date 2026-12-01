/* @vitest-environment jsdom */

import { getListProductsMockHandler } from "@frontend/api/mocks/product/product.msw";
import type { OrderDetailsResponse } from "@frontend/api/models";
import { screen, waitFor, within } from "@testing-library/react";
import { http } from "msw";
import { describe, expect, it } from "vite-plus/test";

import { stubCsrfCookie } from "@/testing/csrf-cookie";
import { createGate } from "@/testing/gate";
import { server } from "@/testing/msw";
import { getFirstLineRow, getNotice, saveQuantity } from "@/testing/order-detail-screen";
import {
  draftOrder,
  eraserId,
  noContent,
  orderId,
  penId,
  problemResponse,
  products,
  serveDetail,
  serveDetailFailingRefetch,
  serveUpdate,
} from "@/testing/orders";
import { renderRoute } from "@/testing/render-route";

const detailPath = `/orders/${orderId}`;
/** CSRF の cookie と商品の一覧を用意する。 */
const prepareOrderScreen = (): void => {
  stubCsrfCookie();
  server.use(getListProductsMockHandler(products));
};

/** 画面を用意し、注文の詳細の応答を order にする。 */
const prepareOrderDetail = (order: OrderDetailsResponse): { order: OrderDetailsResponse } => {
  prepareOrderScreen();
  return serveDetail(order);
};

describe("注文の詳細の画面", () => {
  it("詳細と明細を表示し、下書きなら明細の変更と確定と取消を出す", async () => {
    prepareOrderDetail(draftOrder());

    await renderRoute(detailPath);

    await expect(
      screen.findByRole("heading", { level: 1, name: "注文 C-001" }),
    ).resolves.toBeTruthy();
    expect(getFirstLineRow()?.textContent).toContain("ボールペン");
    expect(screen.getByLabelText("数量")).toHaveProperty("value", "2");
    expect(screen.getByRole("button", { name: "確定する" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "取り消す" })).toBeTruthy();
  });

  it("既存の明細の販売終了の商品は、状態を付けて選択肢に残す", async () => {
    prepareOrderDetail(
      draftOrder({
        lines: [{ lineNumber: 1, productId: eraserId, quantity: 1, unitPrice: 80, amount: 80 }],
      }),
    );

    await renderRoute(detailPath);

    const options = within(await screen.findByLabelText("商品")).getAllByRole("option");
    expect(options.map((option) => option.textContent)).toStrictEqual([
      "商品を選んでください",
      "ボールペン",
      "ノート",
      "消しゴム（販売終了）",
    ]);
  });

  it("引けない商品は productId をそのまま出す", async () => {
    prepareOrderDetail(
      draftOrder({
        lines: [
          { lineNumber: 1, productId: "unknown-product", quantity: 1, unitPrice: 80, amount: 80 },
        ],
      }),
    );

    await renderRoute(detailPath);

    await expect(screen.findByText("unknown-product")).resolves.toBeTruthy();
  });

  it.each([404, 400])("詳細が %i なら not found を表示する", async (status) => {
    prepareOrderScreen();
    server.use(http.get("*/api/v1/orders/:orderId", () => problemResponse(status, "Not Found")));

    await renderRoute(detailPath);

    const heading = await screen.findByRole("heading", { name: "ページが見つかりません" });
    // アプリシェルの main の中に出し、main を重ねない。
    expect(screen.getByRole("main")).toContainElement(heading);
    expect(screen.getByRole("button", { name: "ログアウト" })).toBeTruthy();
  });

  it("下書きでなければ更新の操作を出さない", async () => {
    prepareOrderDetail(draftOrder({ status: "CONFIRMED" }));

    await renderRoute(detailPath);

    await expect(screen.findByText("確定済み")).resolves.toBeTruthy();
    expect(screen.queryByLabelText("数量")).toBeNull();
    expect(screen.queryByRole("button", { name: "確定する" })).toBeNull();
  });

  it("明細の変更を続けて 2 回送ると、2 回目は 1 回目の後に取り直した lockNo で送る", async () => {
    const detail = prepareOrderDetail(draftOrder());
    const bodies = serveUpdate("put", "lines", () => {
      detail.order = draftOrder({ lockNo: detail.order.lockNo + 1 });
      return noContent();
    });
    const { user } = await renderRoute(detailPath);

    await saveQuantity(user, "3");
    await expect(within(getNotice()).findByText("明細を変更しました。")).resolves.toBeTruthy();
    await saveQuantity(user, "4");

    await waitFor(() => {
      expect(bodies).toHaveLength(2);
    });
    expect(bodies).toStrictEqual([
      { lines: [{ productId: penId, quantity: 3 }], lockNo: 1 },
      { lines: [{ productId: penId, quantity: 4 }], lockNo: 2 },
    ]);
  });

  it("明細の変更の後の取り直しが失敗したら、成功に「最新の内容を読み込めませんでした」を足す", async () => {
    prepareOrderScreen();
    serveDetailFailingRefetch(draftOrder());
    serveUpdate("put", "lines", noContent);
    const { user } = await renderRoute(detailPath);

    await saveQuantity(user, "3");

    await expect(within(getNotice()).findByText("明細を変更しました。")).resolves.toBeTruthy();
    expect(getNotice().textContent).toContain("最新の内容を読み込めませんでした。");
  });

  it.each([
    { name: "確定する", path: "confirm", status: "CONFIRMED", message: "注文を確定しました。" },
    { name: "取り消す", path: "cancel", status: "CANCELLED", message: "注文を取り消しました。" },
  ] as const)(
    "「$name」は表示中の lockNo を送り、成功を通知する",
    async ({ name, path, status, message }) => {
      const detail = prepareOrderDetail(draftOrder({ lockNo: 7 }));
      const bodies = serveUpdate("post", path, () => {
        detail.order = draftOrder({ lockNo: 8, status });
        return noContent();
      });
      const { user } = await renderRoute(detailPath);

      await user.click(await screen.findByRole("button", { name }));

      await expect(within(getNotice()).findByText(message)).resolves.toBeTruthy();
      expect(bodies).toStrictEqual([{ lockNo: 7 }]);
      expect(screen.queryByRole("button", { name })).toBeNull();
    },
  );

  it.each([
    { name: "確定する", path: "confirm", message: "注文を確定しました。" },
    { name: "取り消す", path: "cancel", message: "注文を取り消しました。" },
  ] as const)("「$name」の送信中は 2 回目を送らない", async ({ name, path, message }) => {
    prepareOrderDetail(draftOrder());
    const update = createGate();
    const bodies = serveUpdate("post", path, noContent);
    server.use(http.post(`*/api/v1/orders/:orderId/${path}`, () => update.promise, { once: true }));
    const { user } = await renderRoute(detailPath);
    await user.click(await screen.findByRole("button", { name }));

    await user.click(screen.getByRole("button", { name }));
    update.release();

    await expect(within(getNotice()).findByText(message)).resolves.toBeTruthy();
    expect(bodies).toHaveLength(1);
  });
});
