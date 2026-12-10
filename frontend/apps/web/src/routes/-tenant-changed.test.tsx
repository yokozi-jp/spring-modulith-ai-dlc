/* @vitest-environment jsdom */

import { tenantChangedPath } from "@frontend/api/tenant-change-redirect";
import { screen } from "@testing-library/react";
import { describe, expect, it, onTestFinished } from "vite-plus/test";

import { expectStandaloneFrame } from "@/testing/expect-standalone-frame";
import { server } from "@/testing/msw";
import { renderRoute } from "@/testing/render-route";

describe("別のタブでテナントが切り替わった画面", () => {
  it.each([
    {
      locale: "ja" as const,
      heading: "別のタブでテナントが切り替わりました",
      description:
        "この画面は前のテナントのままなので、操作を止めました。トップページを開き直して、切り替えた後のテナントで続けてください。",
      link: "トップページを開き直す",
    },
    {
      locale: "en" as const,
      heading: "The tenant was switched in another tab",
      description:
        "This page still showed the previous tenant, so the action was stopped. Reopen the top page to continue in the tenant you switched to.",
      link: "Reopen the top page",
    },
  ])(
    "$locale：API を呼ばずに、サイドバーなしのヘッダーとフッターと共に、切り替わったことと、トップページを全読み込みで開き直すリンクを出す",
    async ({ locale, heading, description, link }) => {
      const requests: string[] = [];
      const record = ({ request }: { request: Request }): void => {
        requests.push(request.url);
      };
      server.events.on("request:start", record);
      onTestFinished(() => {
        server.events.removeListener("request:start", record);
      });

      await renderRoute(tenantChangedPath, { locale });

      await expect(screen.findByRole("heading", { level: 1, name: heading })).resolves.toBeTruthy();
      expect(screen.getByText(description)).toBeTruthy();
      expect(screen.getByRole("link", { name: link }).getAttribute("href")).toBe("/");
      expectStandaloneFrame(locale);
      expect(requests).toStrictEqual([]);
    },
  );
});
