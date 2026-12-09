// 画面を読み込んだ文書が最初に見たテナントの ID。文書ごとに 1 つで、書き換えない（ADR-153）。
// query の cache から都度読まない。別のタブの切り替えの後に、サイドバーの再取得が画面の一覧より先に終わると、古い画面の操作が新しいテナントの ID で照合を通るためである。
const pinned: { tenantId?: string } = {};

/**
 * まだ値がなければ、テナントの ID を覚える。2 回目からの呼び出しは何もしない。
 * @public
 */
export const pinExpectedTenant = (tenantId: string): void => {
  pinned.tenantId ??= tenantId;
};

/** 覚えたテナントの ID。まだ覚えていなければ undefined を返す。 */
export const expectedTenant = (): string | undefined => pinned.tenantId;
