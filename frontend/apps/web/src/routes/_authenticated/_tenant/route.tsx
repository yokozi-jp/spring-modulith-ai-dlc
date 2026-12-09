import { isTenantNotSelected } from "@frontend/api/api-error";
import { getFindCurrentTenantSuspenseQueryOptions } from "@frontend/api/endpoints/tenancy/tenancy";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { preloadQuery } from "@/api/preload-query";

export const Route = createFileRoute("/_authenticated/_tenant")({
  beforeLoad: async ({ context }) => {
    try {
      await preloadQuery(context.queryClient, getFindCurrentTenantSuspenseQueryOptions());
    } catch (error) {
      if (isTenantNotSelected(error)) {
        // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router は redirect を throw で受け取る。
        throw redirect({ to: "/tenants" });
      }
      throw error;
    }
  },
});
