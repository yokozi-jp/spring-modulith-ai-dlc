import {
  ApiProblemError,
  retryIdempotentMutation,
  retryUnlessClientError,
} from "@frontend/api/api-error";
import { createTenantChangeRedirect } from "@frontend/api/tenant-change-redirect";
import { createUnauthorizedRedirect } from "@frontend/api/unauthorized-redirect";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

/**
 * 本番とテストが同じ設定で使う QueryClient を作る。
 * page は bfcache から戻ったことを知らせる pageshow の発生元で、テストは文書の window の代わりにテストごとの EventTarget を渡す。
 */
export const createQueryClient = (
  page: Pick<Window, "addEventListener"> = globalThis,
): QueryClient => {
  const redirect = createUnauthorizedRedirect(page);
  const tenantChange = createTenantChangeRedirect(page);
  const onError = (error: unknown): void => {
    redirect.onError(error);
    tenantChange.onError(error);
  };
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onSuccess: redirect.onSuccess,
      onError: (error, query) => {
        onError(error);
        // useSuspenseQuery の throwOnError は data が無いときだけ投げるので、403 の再取得では取得済みの data を消して投げさせる。
        // suspense でない Hook の補足の欄も data を失い、欄ごとの扱いになる（docs/frontend/routing-and-state.md#状態表示の分担）。
        if (error instanceof ApiProblemError && error.status === 403) {
          query.setState({ data: undefined, dataUpdatedAt: 0 });
        }
      },
    }),
    mutationCache: new MutationCache({
      onMutate: (_variables, mutation) => {
        tenantChange.onMutate(mutation.meta);
      },
      onSuccess: redirect.onSuccess,
      onError,
      // ponytail: 成功でも失敗（409 を含む）でも、描画中の関係のない query まで全部取り直す。
      // 再取得が性能の問題になったら、mutationKey か meta で絞るか、Orval の mutationInvalidates へ移る（docs/frontend/routing-and-state.md）。
      // Promise を返すので、mutation は再取得が終わるまで pending のままになり、関係のない query が 5xx を返すと再試行と backoff（最大 3 回）の分だけ遅れる。
      // 遅れが画面で問題になったら、refetchType か mutationKey で無効化の範囲を絞る。
      // oxlint-disable-next-line eslint/max-params -- TanStack Query は mutation を onSettled の 5 番目の引数で渡す。
      onSettled: async (_data, error, _variables, _context, mutation) => {
        tenantChange.onSettled(mutation.meta, error);
        // 文書を読み直す遷移を始めたら、前のテナントの query を取り直さない。ログインへの遷移も、取り直しが 401 を重ねるだけなので同じにする。
        if (!tenantChange.isLeaving() && !redirect.isLeaving()) {
          await queryClient.invalidateQueries();
        }
      },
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
