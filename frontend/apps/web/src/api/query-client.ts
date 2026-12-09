import {
  ApiProblemError,
  isTenantMismatch,
  retryIdempotentMutation,
  retryUnlessClientError,
} from "@frontend/api/api-error";
import { createUnauthorizedRedirect } from "@frontend/api/unauthorized-redirect";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

declare module "@tanstack/react-query" {
  interface Register {
    // switchesTenant の mutation は、セッションの選んだテナントを変える。成功したら、呼び出し側が文書を / で読み直す。
    mutationMeta: { switchesTenant?: true };
  }
}

/** 本番とテストが同じ設定で使う QueryClient を作る。 */
export const createQueryClient = (): QueryClient => {
  const redirect = createUnauthorizedRedirect();
  // 古い画面の要求が 403 の不一致になったら、別のタブがテナントを切り替えたので、API を呼ばない画面へ移る（ADR-153）。
  // mutation の後の全無効化の再取得も同じ 403 を返しうるので、文書ごとに 1 回だけ移る。
  let hasLeftForTenantChange = false;
  // この文書がテナントを選び直している間と成功の後は、この文書の要求が前のテナントの ID を添えるので、不一致は別のタブの切り替えではない。
  // 先読み（メニューが閉じた後のポインタの下のリンク）や再取得が不一致になっても移らず、呼び出し側の / の読み直しに任せる。
  let isSwitchingTenant = false;
  const onError = (error: unknown): void => {
    redirect.onError(error);
    if (isTenantMismatch(error) && !hasLeftForTenantChange && !isSwitchingTenant) {
      hasLeftForTenantChange = true;
      globalThis.location.assign("/tenant-changed");
    }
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
        if (mutation.meta?.switchesTenant === true) {
          isSwitchingTenant = true;
        }
      },
      onSuccess: redirect.onSuccess,
      onError,
      // ponytail: 成功でも失敗（409 を含む）でも、描画中の関係のない query まで全部取り直す。
      // 再取得が性能の問題になったら、mutationKey か meta で絞るか、Orval の mutationInvalidates へ移る（docs/frontend/routing-and-state.md）。
      // Promise を返すので、mutation は再取得が終わるまで pending のままになり、関係のない query が 5xx を返すと再試行と backoff（最大 3 回）の分だけ遅れる。
      // 遅れが画面で問題になったら、refetchType か mutationKey で無効化の範囲を絞る。
      // oxlint-disable-next-line eslint/max-params -- TanStack Query は mutation を onSettled の 5 番目の引数で渡す。
      onSettled: async (_data, error, _variables, _context, mutation) => {
        if (mutation.meta?.switchesTenant === true) {
          // 成功したら文書を読み直すので、取り直さない。失敗したら選択は変わっていないので、不一致の扱いを戻して取り直す。
          isSwitchingTenant = error === null;
          if (isSwitchingTenant) {
            return;
          }
        }
        await queryClient.invalidateQueries();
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
