/* @vitest-environment jsdom */

import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { http } from "msw";
import { describe, expect, it } from "vite-plus/test";

import { server } from "@/testing/msw";
import { problemResponse } from "@/testing/problem-response";
import { createTestQueryClient } from "@/testing/query-client";

import { SidebarTenant } from "./sidebar-tenant";

const renderTenant = (): ReturnType<typeof render> =>
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <SidebarTenant />
    </QueryClientProvider>,
  );

describe("サイドバーのテナント名", () => {
  it("選んだテナントの名前を出す", async () => {
    renderTenant();

    await expect(screen.findByText("サンプル商事")).resolves.toBeTruthy();
  });

  it("テナントを読めなくても、エラーにせず何も出さない", async () => {
    let requests = 0;
    server.use(
      http.get("*/api/v1/current-tenant", () => {
        requests += 1;
        return problemResponse(500, "サーバー内部エラー");
      }),
    );
    const { container } = renderTenant();

    await expect.poll(() => requests).toBe(1);

    expect(container.textContent).toBe("");
  });
});
