import { AxeBuilder } from "@axe-core/playwright";
import { idempotencyKeyHeaders } from "@frontend/api/idempotency-key";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { OrderCreatePage } from "../page-objects/order-create-page.ts";
import { OrderDetailPage } from "../page-objects/order-detail-page.ts";
import { OrderListPage } from "../page-objects/order-list-page.ts";
import { test as base } from "./each-test.ts";
import { findCookie } from "./environment.ts";
import type { OrderStatusLabel } from "./order-status.ts";

export interface Product {
  productId: string;
  productCode: string;
  productName: string;
  unitPrice: number;
  onSale: boolean;
}

// 並列のテストと衝突しない客先注文番号。上限の 30 文字に収める。
export const uniqueCode = (prefix: string): string =>
  `${prefix}-${crypto.randomUUID().slice(0, 18)}`;

const createProduct = async (
  page: Page,
  { onSale = true, unitPrice = 1200 }: { onSale?: boolean; unitPrice?: number } = {},
): Promise<Product> => {
  const productCode = `E2E-${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const productName = `E2E 商品 ${productCode}`;
  const csrf = await findCookie(page.context(), "__Host-XSRF-TOKEN");
  const response = await page.request.post("/api/v1/products", {
    headers: { "X-XSRF-TOKEN": csrf.value, ...idempotencyKeyHeaders() },
    data: {
      productCode,
      productName,
      unitPrice,
      salesStatus: onSale ? "ON_SALE" : "DISCONTINUED",
    },
  });
  const { location } = response.headers();
  if (response.status() !== 201 || location === undefined) {
    throw new Error(
      `POST /api/v1/products が ${response.status()} を返しました：${await response.text()}`,
    );
  }
  const productId = location.slice(location.lastIndexOf("/") + 1);
  return { productId, productCode, productName, unitPrice, onSale };
};

interface OrderOptions {
  status?: OrderStatusLabel;
  prefix?: string;
  product?: Product;
}

interface CreatedOrder {
  orderId: string;
  code: string;
}

export interface App {
  page: Page;
  orderCreatePage: OrderCreatePage;
  orderListPage: OrderListPage;
  orderDetailPage: OrderDetailPage;
  createOrder: (options?: OrderOptions) => Promise<CreatedOrder>;
}

// WCAG 2.2 の AA までの規則と best-practice の規則で検査する（ADR-142）。
const axeTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

export const test = base.extend<{
  productFactory: (options?: { onSale?: boolean; unitPrice?: number }) => Promise<Product>;
  orderCreatePage: OrderCreatePage;
  orderListPage: OrderListPage;
  orderDetailPage: OrderDetailPage;
  // 注文を画面で作り、詳細の画面を開いたままにする（ADR-130）。商品を渡さなければ新しく作る。
  createOrder: App["createOrder"];
  app: App;
  makeAxeBuilder: () => AxeBuilder;
  // 今の画面の screenshot と、axe の結果の全体（incomplete を含む）を report に添付し、違反があれば失敗する。
  expectNoA11yViolations: (name: string) => Promise<void>;
  // ページ全体が横にあふれないことを確かめる（WCAG 2.2 SC 1.4.10）。screenshot を report に添付する。
  expectNoHorizontalScroll: (name: string) => Promise<void>;
}>({
  productFactory: async ({ page }, provide) => {
    await provide((options) => createProduct(page, options));
  },
  orderCreatePage: async ({ page }, provide) => {
    await provide(new OrderCreatePage(page));
  },
  orderListPage: async ({ page }, provide) => {
    await provide(new OrderListPage(page));
  },
  orderDetailPage: async ({ page }, provide) => {
    await provide(new OrderDetailPage(page));
  },
  createOrder: async ({ orderCreatePage, orderDetailPage, productFactory }, provide) => {
    await provide(async ({ status = "下書き", prefix = "E2E-ORDER", product } = {}) => {
      const code = uniqueCode(prefix);
      const { productName } = product ?? (await productFactory());
      const orderId = await orderCreatePage.create({ code, productName, quantity: 1 });
      if (status === "確定済み") {
        await orderDetailPage.confirmButton.click();
        await expect(orderDetailPage.confirmedNotice).toBeVisible();
      } else if (status === "取消済み") {
        await orderDetailPage.cancelButton.click();
        await expect(orderDetailPage.cancelledNotice).toBeVisible();
      }
      return { orderId, code };
    });
  },
  app: async ({ page, orderCreatePage, orderListPage, orderDetailPage, createOrder }, provide) => {
    await provide({ page, orderCreatePage, orderListPage, orderDetailPage, createOrder });
  },
  makeAxeBuilder: async ({ page }, provide) => {
    await provide(() => new AxeBuilder({ page }).withTags(axeTags));
  },
  expectNoA11yViolations: async ({ page, makeAxeBuilder }, provide, testInfo) => {
    await provide((name) =>
      base.step(`axe: ${name}`, async () => {
        // 前の操作の hover が残ると色が変わり結果が揺れるので、操作できる要素のない左上へ動かす。
        await page.mouse.move(0, 0);
        await testInfo.attach(name, { body: await page.screenshot(), contentType: "image/png" });
        const results = await makeAxeBuilder().analyze();
        await testInfo.attach(`axe-${name}`, {
          body: JSON.stringify(results, undefined, 2),
          contentType: "application/json",
        });
        const violations = results.violations.map(({ id, nodes, helpUrl }) => ({
          id,
          targets: nodes.map(({ target }) => target.join(" ")),
          helpUrl,
        }));
        expect(violations, `${name} の axe の違反`).toStrictEqual([]);
      }),
    );
  },
  expectNoHorizontalScroll: async ({ page }, provide, testInfo) => {
    await provide((name) =>
      base.step(`横スクロールがない: ${name}`, async () => {
        const { scrollWidth, clientWidth, rootOverflowX, bodyOverflowX } = await page.evaluate(
          () => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
            rootOverflowX: getComputedStyle(document.documentElement).overflowX,
            bodyOverflowX: getComputedStyle(document.body).overflowX,
          }),
        );
        await testInfo.attach(name, { body: await page.screenshot(), contentType: "image/png" });
        expect(scrollWidth, `${name} の scrollWidth`).toBeLessThanOrEqual(clientWidth);
        // overflow-x を hidden や clip にすると scrollWidth に出ないので、あふれを隠していないことも確かめる。
        expect([rootOverflowX, bodyOverflowX], `${name} の overflow-x`).toStrictEqual([
          "visible",
          "visible",
        ]);
      }),
    );
  },
});
export { expect } from "@playwright/test";
