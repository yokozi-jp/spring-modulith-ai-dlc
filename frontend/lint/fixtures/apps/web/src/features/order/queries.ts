import { getListOrdersQueryKey } from "@frontend/api/endpoints/ordering/ordering";
import { queryOptions } from "@tanstack/react-query";

export const orderQueries = queryOptions({ queryKey: getListOrdersQueryKey(), queryFn: () => [] });
