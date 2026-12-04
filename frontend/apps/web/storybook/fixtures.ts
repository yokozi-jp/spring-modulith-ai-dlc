import {
  getFindOrderByIdMockHandler,
  getListOrdersMockHandler,
} from "@frontend/api/mocks/ordering/ordering.msw";
import { getListPaymentsMockHandler } from "@frontend/api/mocks/payment/payment.msw";
import { getListProductsMockHandler } from "@frontend/api/mocks/product/product.msw";
import { getListTenantMembersMockHandler } from "@frontend/api/mocks/tenancy/tenancy.msw";
import type { RequestHandler } from "msw";

import { draftOrder, orderSummary, products } from "@/testing/order-fixtures";

export { orderId } from "@/testing/order-fixtures";

// データは src/testing と共有する。ここは story が API ごとに足す handler の組だけを持つ。
export const productHandlers: RequestHandler[] = [getListProductsMockHandler(products)];

export const orderListHandlers: RequestHandler[] = [
  getListOrdersMockHandler({
    items: [
      orderSummary(),
      orderSummary({
        orderId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        customerOrderCode: "C-002",
        status: "CONFIRMED",
        totalAmount: 900,
      }),
      orderSummary({
        orderId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        customerOrderCode: "C-003",
        status: "CANCELLED",
        totalAmount: 120,
      }),
    ],
  }),
];

export const orderDetailHandlers: RequestHandler[] = [
  getFindOrderByIdMockHandler(draftOrder()),
  getListPaymentsMockHandler({ items: [] }),
  ...productHandlers,
];

export const memberHandlers: RequestHandler[] = [
  getListTenantMembersMockHandler({
    items: [
      { userId: "u-admin", role: "ADMIN" },
      { userId: "u-member", role: "MEMBER" },
    ],
    lockNo: 1,
  }),
];
