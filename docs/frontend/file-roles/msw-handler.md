---
type: Convention
title: ファイルの役割：MSW の handler と fixture
description: src/testing に置く MSW の server と、業務機能の画面のテストが共有する fixture と handler の定義、置き場所と命名、必須の記述、Orval が生成する MSW handler の使い方、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。API を使う画面のテストを書くとき、テストが共有する応答の値や handler を足すときに読む。
tags: [convention, frontend, file-role]
---

# ファイルの役割：MSW の handler と fixture

MSW の server は package ごとに `src/testing/msw.ts` に一つ置き、業務機能の画面のテストが共有する固定の値と handler は `apps/web/src/testing/<feature>.ts` に置く。
応答の値は `@frontend/api/models` の生成型で型を付け、Orval が生成した `get<OperationId>MockHandler` に渡す。
HTTP の境界の置き換えの方針は[フロントエンドのテストと検証](../testing.md#api境界)に、MSW handler の生成は[OrvalとAPI境界](../api-client-orval.md#operationと生成物の扱い)に従う。

## 定義

API を使う component test は、HTTP の境界を MSW で置き換え、Orval の生成関数を module mock で差し替えない。
**MSW の handler と fixture** は、その置き換えのために複数のテストが共有する server、応答の値、handler を足す関数である。
1 つのテストファイルだけが使う fixture と handler は、そのテストファイルに書く（`features/tenancy/pages/tenant-members-page.test.tsx` の `members`）。

- `apps/web/src/testing/msw.ts`：`apps/web` の全テストが共有する server。
  既定の応答は `default-handlers.ts` の組を渡す
- `apps/web/src/testing/default-handlers.ts`：アプリの枠（サイドバー、ヘッダー）と、そこから移る画面が呼ぶ API の既定の応答の組。
  Vitest の server と Storybook の Service Worker が同じ組を使う。
  MSW の server にも Vitest にも依存しない
- `packages/api/src/testing/msw.ts`：`@frontend/api` の全テストが共有する server。既定の handler を持たない
- `apps/web/src/testing/problem-response.ts`：backend と同じ `application/problem+json` の失敗の応答を作る関数
- `apps/web/src/testing/tenancy.ts`：テナントの画面のテストが共有する固定の値と、テナントを選ぶ前の 403 の応答

server の起動、handler の初期化、停止は `each-test.ts` が行う（[テストの道具](testing-helper.md)）。
`each-test.ts` の `afterEach` が `server.resetHandlers()` を呼ぶので、テストが `server.use()` で足した handler はそのテストの中だけで効く。

Orval が生成する MSW handler（`packages/api/src/generated/mocks/<tag>/<tag>.msw.ts`）は、この役割のファイルではなく生成物である。
生成の設定は `frontend/packages/api/orval.config.ts` の `mock` にあり、OpenAPI の example を既定の値にし（`useExamples: true`）、任意の項目にも値を入れる（`override.mock.required: true`）。
生成物は `task api-gen` か `task api-client-gen` で作り直し、手で書き換えない（[生成物のGit管理と再生成](../api-client-orval.md#生成物のgit管理と再生成)）。

## 置き場所と命名

- server は `src/testing/msw.ts` に置き、`server` の名前で export する。
  `apps/web` と `packages/api` は、それぞれ自分の `src/testing/msw.ts` を持つ。
- 業務機能の fixture と handler は `apps/web/src/testing/<feature>.ts` に置き、ファイル名を `features/` の feature の名前と同じにする（`tenancy.ts`）。
  Storybook も同じ値を使うときは、固定の値と応答の値を作る関数を、MSW の server と Vitest に依存しないファイル（`<feature>-fixtures.ts`）に分ける。
  Vitest の server と Storybook が同じ既定の応答を使うときは、その組を `default-handlers.ts` に一つだけ書き、`msw.ts` と `storybook/worker.ts` へ手で写さない。
  `serve` で始まる handler を足す関数は server に依存するので `<feature>.ts` に残す（[Storybook](../storybook.md#画面の-story)）。
- 手書きの server、fixture、handler を `src/generated/` に置かない。
  Orval の `clean` が生成先を消して作り直す。
- 生成 handler は `@frontend/api/mocks/<tag>/<tag>.msw` から import する。
  名前は operationId から作られ、`get<OperationId>MockHandler` になる（`getListTenantMembersMockHandler`）。
- 今の fixture のファイルの名前は、次の形である。
  - **固定の値**：対象の名詞（`tradingTenant`、`goodsTenant`）。
  - **応答の値を作る関数**：対象の名詞（`item`、`itemSummary`）。
  - **応答を作る関数**：応答の意味（`problemResponse`、`tenantNotSelected`）。
  - **handler を足す関数**：`serve` で始める（`serveItem`）。

## 必須の記述

- 応答の値は `@frontend/api/models` の生成型で型を付け、同じ型を手書きしない（`MembershipResponse`、`TenantMembersDetailsResponse`）。
- 値を変えて使う fixture は、既定の値に `overrides: Partial<生成型>` を spread する関数にする（`item(overrides)`）。
- 生成 handler には、fixture か fixture を返す関数を必ず渡す。
  引数を省くと、OpenAPI の example と faker で作った値が返り、配列の件数が 1 から 10 の乱数になる。
- 要求ごとに応答を変える、または要求を記録するときは、生成 handler に関数を渡す（`getListTenantMembersMockHandler(() => state.members)`）。
  関数は MSW の resolver の引数を受け取る（`({ request }) => ...`）。
- 生成 handler は、OpenAPI の成功の status（200、201、204 など）を固定で返す。
- 失敗の応答は、backend と同じ `Content-Type: application/problem+json` と Problem Details の本文で返す（`problemResponse`、`tenantNotSelected`）。
  `apiFetch` は、この `Content-Type` のときだけ本文を `problem` に読む（[transportとruntime検証](../api-client-orval.md#transportとruntime検証)）。
- ID は、版と variant の桁が正しい UUID にする（`11111111-1111-4111-8111-111111111111`）。
  生成 Zod の `zod.uuid()` は、この桁が合わない UUID を拒否する。
- 時刻は `Z` 付きのマイクロ秒精度の RFC 3339 にする（`2026-10-05T01:02:03.123456Z`、[日時とタイムゾーンの規約](../../datetime/timezone-conventions.md)）。

## 依存してよいもの、してはいけないもの

- **依存してよいもの**：`msw` の `http` と `HttpResponse`、`msw/node` の `setupServer`（`msw.ts` だけ）、`@frontend/api/mocks/**`、`@frontend/api/models` の型、同じ `src/testing/` のファイル。
- **依存してはいけないもの**：Base UI、テレメトリ SDK、global の `fetch`、`vi.mock` と `vi.doMock` による module の差し替え。

production source は `msw`、`@frontend/api/mocks/**`、`@/testing/**` を import できない（[ファイルの範囲ごとの制限](../lint-config.md#ファイルの範囲ごとの制限)）。
`packages/api` の `src/testing/` は `package.json` の `exports` に載らないので、アプリから import できない。

## 最小の例と典型的な例

最小の例は、`apps/web` の既定の応答の `apps/web/src/testing/default-handlers.ts` である（抜粋）。
`msw.ts` と `storybook/worker.ts` は、この組を `setupServer` と `setupWorker` に渡すだけである。

```ts
// 業務の画面はテナントを選んだ後に出す。サイドバーは利用者と所属の一覧を読み、そのメニューはメンバーの管理へ移る。
export const defaultHandlers: RequestHandler[] = [
  getFindCurrentTenantMockHandler(tradingTenant),
  getFindCurrentUserMockHandler(signedInUser),
  getListMembershipsMockHandler({ items: [tradingTenant, goodsTenant] }),
  // ...
];
```

`tradingTenant` は、`apps/web/src/testing/tenancy.ts` の固定の値である（抜粋）。

```ts
// テナントの画面のテストが共有する固定の値（生成された MSW handler に渡す）。
export const tradingTenant: MembershipResponse = {
  tenantId: "44444444-4444-4444-8444-444444444444",
  tenantName: "サンプル商事",
};
```

典型的な例は、`apps/web/src/testing/tenancy.ts` の、失敗の応答を作る関数である（抜粋）。
backend と同じ type と Content-Type の Problem Details を返す。

```ts
/** テナントを選ぶ前に業務の API を呼んだときの、backend と同じ 403 の応答。 */
export const tenantNotSelected = (): HttpResponse<JsonBodyType> =>
  HttpResponse.json(
    { type: "/problems/tenant-not-selected", title: "テナントが選ばれていません", status: 403 },
    { status: 403, headers: { "Content-Type": "application/problem+json" } },
  );
```

テストは fixture を生成 handler に渡し、`renderRoute` で画面を描画する（`features/tenancy/pages/tenants-page.test.tsx`）。

```tsx
  it("テナントを選ぶ前に業務の画面を開くと、テナントを選ぶ画面へ移る", async () => {
    server.use(
      http.get("*/api/v1/current-tenant", tenantNotSelected),
      getListMembershipsMockHandler({ items: [tradingTenant, goodsTenant] }),
    );
    const { router } = await renderRoute("/members");

    await expect(
      screen.findByRole("heading", { level: 1, name: "テナントを選んでください" }),
    ).resolves.toBeTruthy();
    expect(router.state.location.pathname).toBe("/tenants");
  });
```

## 対応するテスト

fixture と handler に専用のテストファイルはない。
これらは、使う component test を通して動く。
`server.listen({ onUnhandledRequest: "error" })` により、handler を足し忘れた要求はエラーになる。
`src/testing/**` は coverage の計測から外している。
fixture に渡す値の形が契約と合わないと、生成 handler の引数の型で型検査が落ちる。
使われなくなった fixture と handler の export は、Knip が未使用の export として報告する。

## アンチパターン

- Orval の生成関数や `apiFetch` を `vi.mock` で差し替え、HTTP の境界を通さない。
- 生成 handler を引数なしで呼ぶ。
  配列の件数が実行ごとに変わり、テストの結果が揺れる。
- 生成型で型を付けずに、応答の値を object のリテラルで書く。
  契約が変わっても型検査で気付けない。
- 失敗の応答を `Content-Type: application/problem+json` なしで返す。
  `apiFetch` が `problem` を読まず、画面の分岐が本番と変わる。
- `src/generated/mocks` の生成物を手で直す、または手書きの handler をそこに置く。
- 1 つのテストだけが使う handler を `src/testing/` に置く。

## 作成時のチェックリスト

- [ ] server は package ごとに `src/testing/msw.ts` の一つにし、起動と後片付けを `each-test.ts` に任せる。［自分で点検］
- [ ] 2 つ以上のテストファイルが使う fixture と handler を `testing/<feature>.ts` に置き、ファイル名を feature の名前にする。［自分で点検］
- [ ] ファイル名を kebab-case にする。［Oxlint で検査：unicorn/filename-case］
- [ ] 応答の値は `@frontend/api/models` の生成型で型を付ける。［自分で点検］
- [ ] 生成 handler に渡す値の形が契約と合う。［型検査で検査：生成 handler の引数の型］
- [ ] 生成 handler には、fixture か fixture を返す関数を必ず渡す。［自分で点検］
- [ ] 失敗の応答は `application/problem+json` と Problem Details の本文で返す。［自分で点検］
- [ ] ID は版と variant の桁が正しい UUID にし、時刻は `Z` 付きのマイクロ秒精度にする。［自分で点検］
- [ ] `src/generated/mocks` を手で書き換えない。［Task で検査：api-client-check（エージェントの書き込みは Kiro のフックの block-generated-writes が止める）］
- [ ] production source から `msw`、`@frontend/api/mocks/**`、`@/testing/**` を import しない。［Oxlint で検査：no-restricted-imports］
- [ ] module を `vi.mock` と `vi.doMock` で差し替えない。［Oxlint で検査：vitest/no-restricted-vi-methods］
- [ ] 使わなくなった fixture と handler の export を残さない。［Knip で検査：task fe-knip（未使用の export）］
