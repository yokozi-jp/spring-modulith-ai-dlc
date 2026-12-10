/** 画面を読み込んだ文書が最初に見たテナントの ID を、サーバーの照合へ渡す header の名前（ADR-153）。 */
export const expectedTenantHeader = "X-Expected-Tenant-Id";

// 画面を読み込んだ文書が最初に見たテナントの ID。文書ごとに 1 つで、書き換えない（ADR-153）。
// query の cache から都度読まない。別のタブの切り替えの後に、サイドバーの再取得が画面の一覧より先に終わると、古い画面の操作が新しいテナントの ID で照合を通るためである。
// oxlint-disable-next-line eslint/init-declarations -- 文書が最初のテナントを読むまでは、覚えていないことを undefined で表す。
let pinnedTenantId: string | undefined;

/**
 * まだ値がなければ、テナントの ID を覚える。2 回目からの呼び出しは何もしない。
 * @public
 */
export const pinExpectedTenant = (tenantId: string): void => {
  pinnedTenantId ??= tenantId;
};

/** 覚えたテナントの ID。まだ覚えていなければ undefined を返す。 */
export const expectedTenant = (): string | undefined => pinnedTenantId;

/** 覚えた ID を消し、まだ何も覚えていない文書に戻す。テストの setupFiles（each-test.ts）が、テストごとに呼ぶ。Storybook の RouteScreen も、router を作るたびに呼ぶ。 */
export const resetExpectedTenantForTesting = (): void => {
  pinnedTenantId = undefined;
};
