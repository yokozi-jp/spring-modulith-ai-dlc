import { ApiProblemError } from "@frontend/api/api-error";
import { useSuspenseQuery as useTanStackSuspenseQuery } from "@tanstack/react-query";
import type {
  DefaultError,
  QueryKey,
  UseSuspenseQueryOptions,
  UseSuspenseQueryResult,
} from "@tanstack/react-query";

/**
 * TanStack Query の useSuspenseQuery に、再取得の 403 を投げる処理を足す。
 * TanStack の useSuspenseQuery は data があると error を投げないので、再取得が 403 でも取得済みの data を出し続ける。
 * 403 は再試行しても変わらないので投げて RouteError に渡し、ほかの失敗は取得済みの data を残す。
 */
export const useSuspenseQuery = <
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: UseSuspenseQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
): UseSuspenseQueryResult<TData, TError> => {
  const result = useTanStackSuspenseQuery(options);
  if (result.error instanceof ApiProblemError && result.error.status === 403) {
    throw result.error;
  }
  return result;
};
