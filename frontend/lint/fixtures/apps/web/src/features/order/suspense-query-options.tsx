import {
  getListOrdersSuspenseQueryOptions,
  useListOrders,
} from "@frontend/api/endpoints/ordering/ordering";
import { useQuery } from "@tanstack/react-query";

import { useSuspenseQuery } from "@/api/use-suspense-query";

export const orderReaders = { getListOrdersSuspenseQueryOptions, useListOrders, useQuery, useSuspenseQuery };
