---
type: Convention
title: ファイルの役割：feature の画面
description: features/<feature>/pages/ に置く、一つの URL の画面の component（*-page.tsx）の定義、置き場所と命名、必須の記述、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。業務機能の画面を足すとき、画面の取得、見出し、Empty と Content の分け方、form の送信を書くときに読む。
tags: [convention, frontend, file-role]
---

# ファイルの役割：feature の画面

feature の画面は、一つの URL の画面の表示と利用者の操作を持つ React component であり、`features/<feature>/pages/<画面>-page.tsx` に置いて `<画面>Page` を export する。
初期描画の data は、route の loader と同じ引数で生成の `use<Operation>Suspense()` を呼んで読み、Empty と Content だけを分ける。
route の情報は `getRouteApi` で取り、route を import しない。

## 定義

[route file](route.md) は URL と画面の接続だけを持つため、画面の中身を置く場所が別に要る。
**feature の画面**は、route の `component` に渡す、一つの URL の画面の最上位の component である。
見出し、`<title>`、Empty と Content の分岐を持ち、[feature の component](feature-component.md) と [feature の Hook](feature-hook.md) を組み合わせる。

Loading、Error、存在しない resource の表示は、画面ではなく route の境界が受け持つ（[状態表示の分担](../routing-and-state.md#状態表示の分担)）。
画面は、取得を終えた data で Empty と Content を分ける。

## 置き場所と命名

- `frontend/apps/web/src/features/<feature>/pages/` に置く。
  画面が一つの feature でも `pages/` を作る。`*-page.tsx` が `pages/` の外にあると、`task fe-verify` の配置の検査が失敗にする。
- 同じ feature の component、Hook、module は、`../` を使えないため `@/features/<feature>/...` の alias で import する（`import/no-relative-parent-imports`）。
- ファイル名は、画面を表す名詞に `-page` を付けた kebab-case にする（`tenants-page.tsx`、`tenant-members-page.tsx`）。
- component の名前は、ファイル名を PascalCase にした名前にする（`TenantsPage`、`TenantMembersPage`）。
- テストは画面の隣に `<画面>-page.test.tsx` で置き、観点が多ければ観点の名前で分ける（`<画面>-page-failures.test.tsx` など）。

## 必須の記述

- `export const <画面>Page = (): ReactElement => { ... }` のアロー関数にする。他の feature の component を内側に置くときだけ、route から `children` か slot の props で受ける（[業務機能の境界](../architecture.md#業務機能の境界)）。
- route の情報は、module の先頭で `const routeApi = getRouteApi("<route id>")` を作り、`routeApi.useParams()` か `routeApi.useLoaderDeps()` で読む。
- 初期描画の data は、loader が `get<Operation>SuspenseQueryOptions(...)` に渡すのと同じ引数で、生成の `use<Operation>Suspense(...)` を呼んで読む（[状態表示の分担](../routing-and-state.md#状態表示の分担)）。
  loader と画面が同じ引数を組むときは、引数を組む関数を [feature の module](feature-module.md) に置く。
- 画面の中に `<title>` を描画する（[Effectの禁止](../routing-and-state.md#effectの禁止)）。
- `<h1>` に id を付け、画面を包む `<section>` の `aria-labelledby` で指す。
- 文言は `useTranslation` の `t` で catalog から引く（[フロントエンドの国際化](../i18n.md)）。
- form は `noValidate` を付け、`onSubmit` で `event.preventDefault()` を呼んでから `void form.handleSubmit()` を呼ぶ（[フォームの入力検証](../form-validation.md#送信buttonとhtmlの制約属性)、[Lintを通る書き方](../lint-config.md#lintを通る書き方)）。
- mutation の後の画面遷移と通知は、`mutate` に渡す callback に置く（[mutationの後のcache](../routing-and-state.md#mutationの後のcache)）。
  通知は画面に置かない（[操作の結果の通知](../routing-and-state.md#操作の結果の通知)）。

## 依存してよいもの、してはいけないもの

- **依存してよいもの**：`@frontend/api/endpoints/<tag>/<tag>` の生成 Hook（他の tag も使ってよい）、`@frontend/api/models` の型、`@frontend/api/api-error` の `ApiProblemError`、`@frontend/ui/<部品>`、`@tanstack/react-query` の `useQueryClient`（cache を読むときだけ）、`@tanstack/react-router` の `getRouteApi` と `Link`、`react`、`react-i18next`、`@/components/` の共有の component、`@/lib/`、同じ feature の component、Hook、module。
- **依存してはいけないもの**：`@/routes/**` と `@/routeTree.gen`、他の feature、TanStack Query の取得と mutation の Hook（`useQuery`、`useSuspenseQuery`、`useMutation` など）、`@frontend/api/api-fetch`、Base UI（`@base-ui/**`）、テスト用の部品、テレメトリの SDK、global の `fetch` と `XMLHttpRequest`。

## 最小の例と典型的な例

最小の例は、所属の管理の `features/tenancy/pages/tenant-members-page.tsx` である。
`routeApi.useLoaderDeps()` で読んだ `page` から、loader と同じ引数を `listTenantMembersParams` で組んで一覧を読む。
操作は `useMemberActions` に、表は `MembersTable` に分け、ページの移動は search parameter の `page` へ書く。

```tsx
import { useListTenantMembersSuspense } from "@frontend/api/endpoints/tenancy/tenancy";
import { listTenantMembersQueryLimitDefault } from "@frontend/api/zod/tenancy/tenancy.zod";
import { getRouteApi } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { MembersTable } from "@/features/tenancy/components/members-table";
import { useMemberActions } from "@/features/tenancy/hooks/use-member-actions";
import { listTenantMembersParams } from "@/features/tenancy/member-list";

const routeApi = getRouteApi("/_authenticated/_tenant/members");

export const TenantMembersPage = (): ReactElement => {
  const { t } = useTranslation();
  const { page } = routeApi.useLoaderDeps();
  const navigate = routeApi.useNavigate();
  const { data } = useListTenantMembersSuspense(listTenantMembersParams(page));
  const { isPending, handleChangeRole, handleRemove } = useMemberActions(data.data.lockNo);

  return (
    <section className="flex flex-col gap-6 px-6 py-10 sm:px-10" aria-labelledby="members-heading">
      <title>{t("tenancy.members.title")}</title>
      <div className="flex flex-col gap-2">
        <h1 id="members-heading" className="text-2xl font-semibold">
          {t("tenancy.members.title")}
        </h1>
        <p className="text-muted-foreground">{t("tenancy.members.description")}</p>
      </div>
      <MembersTable
        items={data.data.items}
        page={page}
        limit={listTenantMembersQueryLimitDefault}
        totalItems={data.data.totalItems}
        onPageChange={(next) => {
          void navigate({ search: { page: next } });
        }}
        isPending={isPending}
        onChangeRole={handleChangeRole}
        onRemove={handleRemove}
      />
    </section>
  );
};
```

典型的な例は、テナントの選択の `features/tenancy/pages/tenants-page.tsx` である（抜粋）。
所属が 0 件なら Empty の文言を、それ以外はテナントのボタンを出し、選んだ後の画面遷移を `mutate` に渡す callback に置く。

```tsx
  if (items.length === 0) {
    return (
      <section
        className="flex flex-col gap-4 px-6 py-16 sm:px-10"
        aria-labelledby="tenants-heading"
      >
        <title>{t("tenancy.waitingHeading")}</title>
        <h1 id="tenants-heading" className="text-2xl font-semibold">
          {t("tenancy.waitingHeading")}
        </h1>
        <p className="text-muted-foreground">{t("tenancy.waitingDescription")}</p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-6 px-6 py-16 sm:px-10" aria-labelledby="tenants-heading">
      <title>{t("tenancy.chooseHeading")}</title>
      {/* 見出しと説明は省略 */}
      <ul className="flex flex-col items-start gap-3">
        {items.map(({ tenantId, tenantName }) => (
          <li key={tenantId} className="max-w-full">
            <Button
              type="button"
              disabled={selectTenant.isPending}
              onClick={() => {
                selectTenant.mutate(
                  { data: { tenantId } },
                  {
                    // 選ぶ前に読んだ画面の状態を持ち越さず、focus も文書の先頭に戻すため、文書を読み直す。
                    onSuccess: () => {
                      globalThis.location.assign("/");
                    },
                  },
                );
              }}
            >
              <span className="py-1">{tenantName}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
```

## 対応するテスト

画面のテストは jsdom の component test にし、`renderRoute`（`src/testing/render-route.tsx`）で route の loader と `routerDefaults` ごと描画する。
HTTP は Orval が生成した MSW handler を `server.use()` に渡して置き換え、fixture は `src/testing/<feature>.ts` から使う。
role と label で要素を見つけ、`renderRoute` が返す `user` で操作する（[フロントエンドのテストと検証](../testing.md#書き方)）。
画面が出す状態（成功、Empty、失敗、再試行）を確かめる（[状態遷移](../testing.md#状態遷移)）。

次は、`features/tenancy/pages/tenants-page.test.tsx` の Empty の状態のテストである（抜粋）。

```tsx
  it("所属がないときは、所属を待っていることを伝え、テナントのボタンを出さない", async () => {
    server.use(getListMembershipsMockHandler({ items: [] }));
    const { user } = await renderRoute("/tenants");

    await expect(
      screen.findByRole("heading", { level: 1, name: "所属を待っています" }),
    ).resolves.toBeTruthy();
    expect(screen.getByText(/所属が登録されたあとにこの画面を開き直すと/u)).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
    await user.click(await screen.findByRole("button", { name: /山田 太郎/u }));
    await expect(screen.findByRole("menuitem", { name: "ログアウト" })).resolves.toBeTruthy();
  });
```

## アンチパターン

- loader と異なる引数で生成 Hook を呼ぶ。
  query key が一致せず、loader が入れた cache を使わずに取得し直す。
- 画面の中に、読み込み中、取得の失敗、存在しない resource の表示を書く。
- `error.message` を画面に出す。
- route を import して、route の情報を読む。
- 他の feature の画面や component を import する。
  複数の feature を使う画面は、route で合成する。
- 入力の誤りを理由に、送信の button を `disabled` にする。
- import の上限に当たったときに、責務の境界ではなく import の数で分ける（[責務の分け方](../component-design.md#責務の分け方)）。

## 作成時のチェックリスト

- [ ] `features/<feature>/pages/` に、画面を表す名詞に `-page` を付けた名前で置く。［配置の検査：frontend/lint/feature-layout.test.js］
- [ ] ファイル名を kebab-case にする。［Oxlint で検査：unicorn/filename-case］
- [ ] component をアロー関数で書き、一つのファイルに一つだけ書く。［Oxlint で検査：func-style、function-style/arrow-only、react/function-component-definition、react/no-multi-comp］
- [ ] 画面のファイルから component 以外を export しない。［Oxlint で検査：react/only-export-components］
- [ ] route を import せず、route の情報は `getRouteApi` で取る。Base UI、テスト用の部品、テレメトリの SDK も import しない。［Oxlint で検査：no-restricted-imports］
- [ ] 他の feature を import しない。［Oxlint で検査：feature-boundaries/no-cross-feature-import］
- [ ] 初期描画の data は、loader と同じ引数で生成の `use<Operation>Suspense()` を呼んで読む。［TanStack Query の取得の Hook の import は Oxlint で検査：no-restricted-imports。引数が loader と同じかは自分で点検］
- [ ] Loading、Error、Not Found を画面に書かず、Empty と Content だけを分ける。［自分で点検］
- [ ] `<title>` を描画し、`<h1>` の id を `<section>` の `aria-labelledby` で指す。［自分で点検］
- [ ] 文言を JSX に直接書かず、catalog の key を `t` で引く。［JSX の子は Oxlint で検査：react/jsx-no-literals。属性の文言は自分で点検］
- [ ] Effect を使わない。［Oxlint で検査：react-rules/no-effect］
- [ ] mutation の後の画面遷移と通知を、`mutate` に渡す callback に置く。［Oxlint で検査：generated-api/no-mutation-callbacks-in-options、generated-api/require-mutation-notice（通知の渡し忘れ）］
- [ ] form に `noValidate` を付け、送信の button を入力の誤りで `disabled` にしない。［自分で点検］
- [ ] async 関数を event handler に直接渡さない。［Oxlint で検査：typescript/no-misused-promises］
- [ ] import の上限に当たったら、責務の境界で component か Hook に分ける。［Oxlint で検査：import/max-dependencies（分け方は自分で点検）］
- [ ] `fetch` と `XMLHttpRequest` を直接使わない。［Oxlint で検査：no-restricted-globals、no-restricted-properties］
- [ ] 画面のテストを画面の隣に置き、`renderRoute` で描画して、画面が出す状態を確かめる。［自分で点検］
- [ ] テスト名を、利用者から見える振る舞いの日本語で書き、「こと」で終えない。［Oxlint で検査：vitest/valid-title（日本語を含むことと「こと」で終わらないことだけ。振る舞いかは自分で点検）］
- [ ] テストで `data-testid`、`*ByTestId` の query、snapshot を使わない。［Oxlint で検査：test-queries/no-test-id、vitest/no-restricted-matchers］
