import {
  getFindOrderByIdMockHandler,
  getListOrdersMockHandler,
} from "@frontend/api/mocks/ordering/ordering.msw";
import { getListPaymentsMockHandler } from "@frontend/api/mocks/payment/payment.msw";
import { getListProductsMockHandler } from "@frontend/api/mocks/product/product.msw";
import {
  getFindCurrentTenantMockHandler,
  getListTenantMembersMockHandler,
} from "@frontend/api/mocks/tenancy/tenancy.msw";
import type { OrderDetailsResponse, OrderSummaryResponse } from "@frontend/api/models";

const penId = "11111111-1111-4111-8111-111111111111";
const notebookId = "22222222-2222-4222-8222-222222222222";
const orderId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

/** 業務の画面が最初に呼ぶ、選択済みのテナント。 */
export const tenantHandlers = [
  getFindCurrentTenantMockHandler({
    tenantId: "44444444-4444-4444-8444-444444444444",
    tenantName: "サンプル商事",
  }),
];

export const productHandlers = [
  getListProductsMockHandler({
    items: [
      {
        productId: penId,
        productCode: "P-001",
        productName: "ボールペン",
        salesStatus: "ON_SALE",
        unitPrice: 120,
      },
      {
        productId: notebookId,
        productCode: "P-002",
        productName: "ノート",
        salesStatus: "ON_SALE",
        unitPrice: 300,
      },
    ],
  }),
];

const summary = (overrides: Partial<OrderSummaryResponse>): OrderSummaryResponse => ({
  orderId,
  customerOrderCode: "C-001",
  status: "DRAFT",
  orderedAt: "2026-10-05T01:02:03.123456Z",
  totalAmount: 240,
  lockNo: 1,
  ...overrides,
});

export const orderListHandlers = [
  getListOrdersMockHandler({
    items: [
      summary({}),
      summary({
        orderId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        customerOrderCode: "C-002",
        status: "CONFIRMED",
        totalAmount: 900,
      }),
      summary({
        orderId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        customerOrderCode: "C-003",
        status: "CANCELLED",
        totalAmount: 120,
      }),
    ],
  }),
];

export const orderDetailHandlers = (
  order: Partial<OrderDetailsResponse> = {},
): ReturnType<typeof getFindOrderByIdMockHandler>[] => [
  getFindOrderByIdMockHandler({
    ...summary({}),
    lines: [{ lineNumber: 1, productId: penId, quantity: 2, unitPrice: 120, amount: 240 }],
    ...order,
  }),
  getListPaymentsMockHandler({ items: [] }),
  ...productHandlers,
];

export const memberHandlers = [
  getListTenantMembersMockHandler({
    items: [
      { userId: "u-admin", role: "ADMIN" },
      { userId: "u-member", role: "MEMBER" },
    ],
    lockNo: 1,
  }),
];
