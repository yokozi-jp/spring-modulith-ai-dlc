import { getListTenantMembersSuspenseQueryOptions } from "@frontend/api/endpoints/tenancy/tenancy";
import {
  ListTenantMembersQueryParams,
  listTenantMembersQueryPageDefault,
} from "@frontend/api/zod/tenancy/tenancy.zod";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";

import { preloadQuery } from "@/api/preload-query";
import { listTenantMembersParams } from "@/features/tenancy/member-list";
import { TenantMembersPage } from "@/features/tenancy/pages/tenant-members-page";
import { pageSearch } from "@/lib/page-search";

export const Route = createFileRoute("/_authenticated/_tenant/members")({
  staticData: { breadcrumb: "tenancy.manageMembers" },
  validateSearch: pageSearch(ListTenantMembersQueryParams.shape.page),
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
