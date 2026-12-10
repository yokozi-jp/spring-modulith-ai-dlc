import { getListTenantMembersSuspenseQueryOptions } from "@frontend/api/endpoints/tenancy/tenancy";
import { listTenantMembersQueryPageDefault } from "@frontend/api/zod/tenancy/tenancy.zod";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";

import { preloadQuery } from "@/api/preload-query";
import { listTenantMembersParams, listTenantMembersSearch } from "@/features/tenancy/member-list";
import { TenantMembersPage } from "@/features/tenancy/pages/tenant-members-page";
import { withDefaultsOnInvalid } from "@/lib/search-params";

export const Route = createFileRoute("/_authenticated/_tenant/members")({
  staticData: { breadcrumb: "tenancy.manageMembers" },
  validateSearch: withDefaultsOnInvalid(listTenantMembersSearch),
  // 最初のページは /members だけで表し、/members?page=1 という別の URL を作らない（docs/frontend/url-design.md）。
  search: { middlewares: [stripSearchParams({ page: listTenantMembersQueryPageDefault })] },
  loaderDeps: ({ search: { page } }) => ({ page }),
  loader: ({ context, deps: { page } }) =>
    preloadQuery(
      context.queryClient,
      getListTenantMembersSuspenseQueryOptions(listTenantMembersParams(page)),
    ),
  component: TenantMembersPage,
});
