import { expect, test as base } from "@playwright/test";

// 全テストの前後に毎回動く準備と後片付け。spec と fixtures.ts の test は、ここの test を広げる（docs/e2e/testing-strategy.md）。
export const test = base.extend<{ cspMessages: string[] }>({
  // task e2e は Faro を有効にしてビルドする（ADR-068）が、Collector は起動しないので、/collect を既定で 202 で返す。
  // page.route は context.route より優先されるので、spec ごとに上書きできる。
  context: async ({ context }, provide) => {
    await context.route("**/collect", (route) => route.fulfill({ status: 202 }));
    await provide(context);
  },
  // Content Security Policy の違反は console に出る。開いたすべてのタブと、Keycloak の画面のメッセージも区別せずに集め、テストの終わりに違反がないことを確かめる。
  cspMessages: [
    async ({ context }, provide) => {
      const cspMessages: string[] = [];
      context.on("console", (message) => {
        if (message.text().includes("Content Security Policy")) {
          cspMessages.push(message.text());
        }
      });
      await provide(cspMessages);
      expect(cspMessages).toStrictEqual([]);
    },
    { auto: true },
  ],
});
