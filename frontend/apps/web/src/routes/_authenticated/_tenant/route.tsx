import { isTenantNotSelected } from "@frontend/api/api-error";
import { getFindCurrentTenantSuspenseQueryOptions } from "@frontend/api/endpoints/tenancy/tenancy";
import { pinExpectedTenant } from "@frontend/api/expected-tenant";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { preloadQuery } from "@/api/preload-query";

export const Route = createFileRoute("/_authenticated/_tenant")({
  beforeLoad: async ({ context }) => {
    try {
      const { data } = await preloadQuery(
        context.queryClient,
        getFindCurrentTenantSuspenseQueryOptions(),
      );
      // 文書が最初に見たテナントを、以後の API の要求に添える。2 回目からは書き換えない（ADR-153）。
      pinExpectedTenant(data.tenantId);
    } catch (error) {
      if (isTenantNotSelected(error)) {
        // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router は redirect を throw で受け取る。
        throw redirect({ to: "/tenants" });
      }
      throw error;
    }
  },
});
