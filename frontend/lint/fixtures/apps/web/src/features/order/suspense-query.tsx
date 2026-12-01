import { useListOrdersSuspense } from "@frontend/api/endpoints/ordering/ordering";
import {
  useSuspenseInfiniteQuery,
  useSuspenseQueries,
  useSuspenseQuery,
} from "@tanstack/react-query";

export const orderReaders = {
  useListOrdersSuspense,
  useSuspenseInfiniteQuery,
  useSuspenseQueries,
  useSuspenseQuery,
};
