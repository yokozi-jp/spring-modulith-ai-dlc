import { useListOrdersSuspense } from "@frontend/api/endpoints/ordering/ordering";
import { useSuspenseQuery } from "@tanstack/react-query";
import { describe, expect, it } from "vite-plus/test";

describe("useSuspenseQuery", () => {
  it("TanStack の useSuspenseQuery と生成の Hook を読む", () => {
    expect([useListOrdersSuspense, useSuspenseQuery]).toHaveLength(2);
  });
});
