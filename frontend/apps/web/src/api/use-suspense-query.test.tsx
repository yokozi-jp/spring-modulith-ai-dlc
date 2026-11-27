/* @vitest-environment jsdom */

import { ApiProblemError } from "@frontend/api/api-error";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vite-plus/test";

import { useSuspenseQuery } from "@/api/use-suspense-query";
import { createTestQueryClient } from "@/testing/query-client";

const queryKey = ["/api/items"];

const Items = (): ReactElement => {
  const { data, error } = useSuspenseQuery({
    queryKey,
    queryFn: () =>
      Promise.reject(
        new ApiProblemError(500, { status: 500, title: "Error", type: "about:blank" }),
      ),
  });
  return (
    <p>
      {data} {error?.message}
    </p>
  );
};

describe("useSuspenseQuery", () => {
  it("取得済みの data があるときの再取得が 403 以外の失敗なら、data を出したまま error を返す", async () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(queryKey, "cached");
    render(
      <QueryClientProvider client={queryClient}>
        <Items />
      </QueryClientProvider>,
    );

    await act(() => queryClient.invalidateQueries());

    await expect(
      screen.findByText("cached API request failed with status 500"),
    ).resolves.toBeTruthy();
  });
});
