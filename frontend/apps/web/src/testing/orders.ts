import { getFindOrderByIdMockHandler } from "@frontend/api/mocks/ordering/ordering.msw";
import { getListPaymentsMockHandler } from "@frontend/api/mocks/payment/payment.msw";
import { getListProductsMockHandler } from "@frontend/api/mocks/product/product.msw";
import type { OrderDetailsResponse } from "@frontend/api/models";
import { http, HttpResponse } from "msw";
import type { DefaultBodyType, JsonBodyType } from "msw";

import { stubCsrfCookie } from "./csrf-cookie";
import { server } from "./msw";
import { products } from "./order-fixtures";

/** backend と同じ application/problem+json の失敗の応答。 */
export const problemResponse = (
  status: number,
  title: string,
  extra: Record<string, unknown> = {},
): HttpResponse<JsonBodyType> =>
  HttpResponse.json(
    { type: "about:blank", title, status, ...extra },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

/** 詳細の GET が返す注文を、テストの途中で差し替えられるようにする。決済の参照は既定で 0 件を返す。 */
export const serveDetail = (initial: OrderDetailsResponse): { order: OrderDetailsResponse } => {
  const state = { order: initial };
  server.use(
    getFindOrderByIdMockHandler(() => state.order),
    getListPaymentsMockHandler({ items: [] }),
  );
  return state;
};

/** CSRF の cookie と商品の一覧を用意する。 */
export const prepareOrderScreen = (): void => {
  stubCsrfCookie();
  server.use(getListProductsMockHandler(products));
};

/** 画面を用意し、注文の詳細の応答を order にする。 */
export const prepareOrderDetail = (
  order: OrderDetailsResponse,
): { order: OrderDetailsResponse } => {
  prepareOrderScreen();
  return serveDetail(order);
};

/** 更新系の要求の本文を記録し、respond の応答を返す。 */
export const serveUpdate = (
  method: "put" | "post",
  path: string,
  respond: () => Response,
): unknown[] => {
  const bodies: unknown[] = [];
  server.use(
    http[method](`*/api/v1/orders/:orderId/${path}`, async ({ request }) => {
      bodies.push(await request.json());
      return respond();
    }),
  );
  return bodies;
};

export const noContent = (): HttpResponse<DefaultBodyType> =>
  new HttpResponse(undefined, { status: 204 });

/** 最初の詳細の GET だけ成功させ、mutation の後の再取得を 500 にする。決済の参照は既定で 0 件を返す。 */
export const serveDetailFailingRefetch = (order: OrderDetailsResponse): void => {
  let requests = 0;
  server.use(
    http.get("*/api/v1/orders/:orderId", () => {
      requests += 1;
      return requests === 1
        ? HttpResponse.json(order)
        : problemResponse(500, "Internal Server Error");
    }),
    getListPaymentsMockHandler({ items: [] }),
  );
};
