import { getListOrdersQueryKey } from "@frontend/api/endpoints/ordering/ordering";
import { queryOptions } from "@tanstack/react-query";

export const customerQueries = queryOptions({ queryKey: getListOrdersQueryKey(), queryFn: () => [] });
