import type {
  OrderDetailsResponse,
  OrderSummaryResponse,
  ProductSummaryListResponse,
} from "@frontend/api/models";

// ブラウザでも動く固定の値。テスト（orders.ts）と Storybook（storybook/）が共有する。
// MSW の server や Vitest に依存するものは、ここへ置かず orders.ts に置く。
// 注文の画面のテストが共有する固定の値（生成された MSW handler に渡す）。
export const penId = "11111111-1111-4111-8111-111111111111";
export const notebookId = "22222222-2222-4222-8222-222222222222";
export const eraserId = "33333333-3333-4333-8333-333333333333";
export const orderId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

export const products: ProductSummaryListResponse = {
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
    {
      productId: eraserId,
      productCode: "P-003",
      productName: "消しゴム",
      salesStatus: "DISCONTINUED",
      unitPrice: 80,
    },
  ],
};

export const orderSummary = (
  overrides: Partial<OrderSummaryResponse> = {},
): OrderSummaryResponse => ({
  orderId,
  customerOrderCode: "C-001",
  status: "DRAFT",
  orderedAt: "2026-10-05T01:02:03.123456Z",
  totalAmount: 240,
  lockNo: 1,
  ...overrides,
});

export const draftOrder = (
  overrides: Partial<OrderDetailsResponse> = {},
): OrderDetailsResponse => ({
  orderId,
  customerOrderCode: "C-001",
  status: "DRAFT",
  orderedAt: "2026-10-05T01:02:03.123456Z",
  totalAmount: 240,
  lockNo: 1,
  lines: [{ lineNumber: 1, productId: penId, quantity: 2, unitPrice: 120, amount: 240 }],
  ...overrides,
});
