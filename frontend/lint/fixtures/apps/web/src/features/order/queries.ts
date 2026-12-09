import { getListTenantMembersQueryKey } from "@frontend/api/endpoints/tenancy/tenancy";
import { queryOptions } from "@tanstack/react-query";

export const orderQueries = queryOptions({ queryKey: getListTenantMembersQueryKey(), queryFn: () => [] });
