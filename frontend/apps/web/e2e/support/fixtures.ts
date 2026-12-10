import { AxeBuilder } from "@axe-core/playwright";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { TenantsPage } from "../page-objects/tenants-page.ts";
import { test as base } from "./each-test.ts";

export interface App {
  page: Page;
}

// WCAG 2.2 の AA までの規則と best-practice の規則で検査する（ADR-142）。
const axeTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

export const test = base.extend<{
  // 利用者が選んだ配色。test.use で渡すと、各文書の読み込みの前に localStorage へ保存する（docs/frontend/dark-mode.md）。
  theme: "light" | "dark" | undefined;
  app: App;
  tenantsPage: TenantsPage;
  makeAxeBuilder: () => AxeBuilder;
  // 今の画面の screenshot と、axe の結果の全体（incomplete を含む）を report に添付し、違反があれば失敗する。
  expectNoA11yViolations: (name: string) => Promise<void>;
  // ページ全体が横にあふれないことを確かめる（WCAG 2.2 SC 1.4.10）。
  expectNoHorizontalScroll: (name: string) => Promise<void>;
}>({
  theme: [undefined, { option: true }],
  context: async ({ context, theme }, provide) => {
    if (theme !== undefined) {
      await context.addInitScript((value) => {
        localStorage.setItem("theme", value);
      }, theme);
    }
    await provide(context);
  },
  tenantsPage: async ({ page }, provide) => {
    await provide(new TenantsPage(page));
  },
  app: async ({ page }, provide) => {
    await provide({ page });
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
  expectNoHorizontalScroll: async ({ page }, provide) => {
    await provide((name) =>
      base.step(`横スクロールがない: ${name}`, async () => {
        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(scrollWidth, `${name} の scrollWidth`).toBeLessThanOrEqual(clientWidth);
      }),
    );
  },
});
export { expect } from "@playwright/test";
