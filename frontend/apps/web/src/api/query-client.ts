import {
  ApiProblemError,
  retryIdempotentMutation,
  retryUnlessClientError,
} from "@frontend/api/api-error";
import { createUnauthorizedRedirect } from "@frontend/api/unauthorized-redirect";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

/** 本番とテストが同じ設定で使う QueryClient を作る。 */
export const createQueryClient = (): QueryClient => {
  const redirect = createUnauthorizedRedirect();
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      ...redirect,
      onError: (error, query) => {
        redirect.onError(error);
        // useSuspenseQuery の throwOnError は data が無いときだけ投げるので、403 の再取得では取得済みの data を消して投げさせる。
        // suspense でない Hook の補足の欄も data を失い、その欄の error の表示になる（docs/frontend/routing-and-state.md#状態表示の分担）。
        if (error instanceof ApiProblemError && error.status === 403) {
          query.setState({ data: undefined, dataUpdatedAt: 0 });
        }
      },
    }),
    mutationCache: new MutationCache({
      ...redirect,
      // ponytail: 成功でも失敗（409 を含む）でも、描画中の関係のない query まで全部取り直す。
      // 再取得が性能の問題になったら、mutationKey か meta で絞るか、Orval の mutationInvalidates へ移る（docs/frontend/routing-and-state.md）。
      // Promise を返すので、mutation は再取得が終わるまで pending のままになり、関係のない query が 5xx を返すと再試行と backoff（最大 3 回）の分だけ遅れる。
      // 遅れが画面で問題になったら、refetchType か mutationKey で無効化の範囲を絞る。
      onSettled: () => queryClient.invalidateQueries(),
    }),
    defaultOptions: {
      queries: { retry: retryUnlessClientError },
      // 再試行は同じ変数で mutationFn を呼ぶので、変数の headers の Idempotency-Key も同じになる（ADR-126）。
      // キーを送らない mutation（テナントの選択）は、呼び出し側で retry: false にする。そのような操作の一覧は api-error.test.ts が契約から確かめる。
      mutations: { retry: retryIdempotentMutation },
    },
  });
  return queryClient;
};
