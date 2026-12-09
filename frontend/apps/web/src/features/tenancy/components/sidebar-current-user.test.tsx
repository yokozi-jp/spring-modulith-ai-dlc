/* @vitest-environment jsdom */

import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { http } from "msw";
import { describe, expect, it } from "vite-plus/test";

import { server } from "@/testing/msw";
import { problemResponse } from "@/testing/problem-response";
import { createTestQueryClient } from "@/testing/query-client";

import { SidebarCurrentUser } from "./sidebar-current-user";

const renderUser = (): ReturnType<typeof render> =>
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <SidebarCurrentUser />
    </QueryClientProvider>,
  );

describe("サイドバーのログインした利用者", () => {
  it("名前とメールアドレスを出す", async () => {
    renderUser();

    await expect(screen.findByText("山田 太郎")).resolves.toBeTruthy();
    expect(screen.getByText("yamada@example.test")).toBeTruthy();
  });

  it("利用者を読めなくても、エラーにせず何も出さない", async () => {
    let requests = 0;
    server.use(
      http.get("*/api/v1/current-user", () => {
        requests += 1;
        return problemResponse(500, "サーバー内部エラー");
      }),
    );
    const { container } = renderUser();

    await expect.poll(() => requests).toBe(1);

    expect(container.textContent).toBe("");
  });
});
