---
type: Convention
title: ファイルの役割：feature の component
description: features/<feature>/components/ に置く、一つの feature の画面の一部を描画する業務 component の定義、置き場所と命名、props と event、form の field group、必須の記述、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。画面の一部を component に分けるとき、表、入力欄、操作の button の component を足すときに読む。
tags: [convention, frontend, file-role]
---

# ファイルの役割：feature の component

feature の component は、一つの feature の画面の一部を描画する業務 component であり、`features/<feature>/components/<名前>.tsx` に一つずつ置いて export する。
data と操作は props で受け、event を受ける props は `on` で始める。
UI primitive は `@frontend/ui` から使い、文言は catalog から引き、HTML の native semantics を保つ。

## 定義

画面の component がすべてを描画すると、一つの component が多くを知り、多くを処理する。
**feature の component** は、[feature の画面](feature-page.md)から責務ごとに分けた、特定の業務機能の data とロジックを持つ component である（[共通componentと業務component](../component-design.md#共通componentと業務component)）。
業務に依存しない UI primitive は、`packages/ui`（`@frontend/ui`）に置き、feature の component にしない。

feature の component は、次の三つの形のどれかである。

- **props で受ける component**：data と callback を props で受けて描画する（`members-table.tsx`）。
- **form の field group**：TanStack Form の `withFieldGroup` で作り、複数の form が共有する入力欄を描画する。
  `withFieldGroup` は [feature の form の組み立て](feature-form.md)が作る。
- **補足の欄**：画面の主な内容とは別の情報を、suspense なしの生成 Hook で自分で読み、Loading と Error を欄の中で出す。
  この形を使える条件は[状態表示の分担](../routing-and-state.md#状態表示の分担)の例外に限る。

今のアプリにあるのは props で受ける component と、アプリシェルのサイドバーの補足の欄（`sidebar-tenant.tsx`、`sidebar-current-user.tsx`）で、field group の例は架空の品目の feature（`features/items/`）で書く。
サイドバーの欄は、読み込み中も失敗も何も出さない（[状態表示の分担](../routing-and-state.md#状態表示の分担)）。

## 置き場所と命名

- `frontend/apps/web/src/features/<feature>/components/` に置く。
  `components/` は、feature に component ができた時点で作る。
- component の名前は PascalCase で業務か役割を表し、ファイル名はその kebab-case にする（`MembersTable` は `members-table.tsx`）。
- props は camelCase にし、event を受ける props は `on` で始める（`onChangeRole`、`onRemove`）。
- 命名の正文は [componentの命名と設計](../component-design.md#命名)にある。

## 必須の記述

- `export const <名前> = ({ ... }: { ... }): ReactElement => { ... }` のアロー関数で書く。
  field group だけは `export const <名前> = withFieldGroup({ ... })` にし、`render` に `<名前>Render` の名前付きの関数式を渡す。
- props は引数の分割代入で受け、props の型は引数に型の literal で書く。
  同じファイルに props の名前付きの型（`type MembersTableProps`）を宣言しない。
  import した型（`ErrorComponentProps`）と、`Omit` などの型の関数は使ってよい。
- boolean の props は `is`、`has`、`can`、`should` で始める（`isPending`、`hasError`）。
- component の中で定義して event の props に渡す関数は、`handle<操作>` と名付ける（`handleSelect`）。
  props で受けた callback は、名前を変えずにそのまま渡してよい（`onClick={onRemove}`）。
- 一つのファイルに component を一つだけ置き、component 以外を export しない。
- 文言は `useTranslation` の `t` で catalog から引く。
- 区分値の表示名は、[feature の module](feature-module.md) の関数か、catalog の key の対応で引く（[区分値の表示](../component-design.md#区分値の表示)）。
- button の見た目の link は `<Link className={buttonVariants(...)}>` で書く（[UIの書き方](../ui-and-style.md#uiの書き方)）。
- Tailwind の class は完全な文字列で書く。
- 表は `<th scope="col">`、絞り込みの link は `<nav aria-label>` と `aria-current` のように、native の要素と属性で意味を表す。
- 入力欄は `<label htmlFor>` で名前を付け、`required`、`maxLength`、`min`、`max` を入力の条件に合わせる。
  誤りがある欄には `aria-invalid` を付け、`aria-describedby` で文言を指し、文言を欄の直下に出す（[フォームの入力検証](../form-validation.md)）。
- 入力欄の id は、画面か form の `useId()` を `idPrefix` として受けて組む。
- 状態の変化を読み上げる領域には `<output>` を使い、最初の描画から置く。

## 依存してよいもの、してはいけないもの

- **依存してよいもの**：`@frontend/ui/<部品>`、`@frontend/api/models` の型、`@tanstack/react-router` の `Link`、`react`（`useId`、`useState`）、`react-i18next`、同じ feature の module と component、同じ feature の Hook の型（`ReturnType<typeof useMemberActions>`）。
  補足の欄だけは、`@frontend/api/endpoints/<tag>/<tag>` の suspense なしの生成 Hook を使う。
- **依存してはいけないもの**：`@/routes/**` と `@/routeTree.gen`、他の feature、Base UI（`@base-ui/**`）、テスト用の部品、テレメトリの SDK、global の `fetch` と `XMLHttpRequest`。

## 最小の例と典型的な例

最小の例は、所属の一覧を描画する `features/tenancy/components/members-table.tsx` である（抜粋）。
data、ページ、操作の callback を props で受け、`@frontend/ui/data-table` の `DataTable` に列を渡す。
役割の表示名は catalog の key の対応で引き、操作の後の処理は Hook が持つ。
列の `renderCell` は描画のたびに呼ぶ関数なので、props の `isPending` と callback を閉じ込めてよい（[テーブル画面のページング](../table-screens.md#datatable)）。

```tsx
const roles = ["ADMIN", "MEMBER"] as const;

const roleLabels = {
  ADMIN: "tenancy.members.role.admin",
  MEMBER: "tenancy.members.role.member",
} as const satisfies Record<(typeof roles)[number], string>;

export const MembersTable = ({
  items,
  page,
  limit,
  totalItems,
  onPageChange,
  isPending,
  onChangeRole,
  onRemove,
}: {
  items: readonly TenantMemberResponse[];
  page: number;
  limit: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  isPending: boolean;
  onChangeRole: (userId: string, role: string) => void;
  onRemove: (userId: string) => void;
}): ReactElement => {
  const { t } = useTranslation();

  const columns: DataTableColumn<TenantMemberResponse>[] = [
    {
      id: "userId",
      header: t("tenancy.members.userId"),
      renderCell: (member) => <code>{member.userId}</code>,
    },
    {
      id: "role",
      header: t("tenancy.members.roleColumn"),
      renderCell: (member) => (
        <NativeSelect
          aria-label={t("tenancy.members.roleOf", { userId: member.userId })}
          value={member.role}
          disabled={isPending}
          onChange={(event) => {
            onChangeRole(member.userId, event.currentTarget.value);
          }}
        >
          {roles.map((value) => (
            <NativeSelectOption key={value} value={value}>
              {t(roleLabels[value])}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ),
    },
    // 所属を外す button の列は省略
  ];

  return (
    <DataTable
      columns={columns}
      data={items}
      getRowId={(member) => member.userId}
      page={page}
      limit={limit}
      totalItems={totalItems}
      onPageChange={onPageChange}
      labels={{
        pagination: t("pagination.label"),
        firstPage: t("pagination.first"),
        previousPage: t("pagination.previous"),
        nextPage: t("pagination.next"),
        lastPage: t("pagination.last"),
        pageStatus: (current, pageCount) => t("pagination.status", { page: current, pageCount }),
      }}
    />
  );
};
```

典型的な例は、品目の名前の入力欄を描画する field group である（架空の `features/items/components/item-name-field.tsx`）。
送信時の検証の誤りとサーバーの 400 の誤りを欄の直下に出し、上限の文字数は入力 schema と同じ定数を `maxLength` に渡す。

```tsx
export const ItemNameField = withFieldGroup({
  defaultValues: { name: "" },
  props: defaultProps,
  // oxlint-disable-next-line eslint/func-name-matching -- React の component として hook を呼ぶため、名前を大文字で始める。
  render: function ItemNameFieldRender({ group, idPrefix, serverError, onFieldChange }) {
    const { t } = useTranslation();
    const id = `${idPrefix}-name`;
    const errorId = `${id}-error`;

    return (
      <group.Field name="name">
        {(field) => {
          const error = firstErrorMessage(field.state.meta.errors) ?? serverError;
          return (
            <div className="flex flex-col gap-1">
              <Label htmlFor={id}>{t("items.fields.name")}</Label>
              <Input
                id={id}
                required
                maxLength={nameMax}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => {
                  field.handleChange(event.target.value);
                  onFieldChange("name");
                }}
                {...(error === undefined
                  ? {}
                  : { "aria-invalid": true, "aria-describedby": errorId })}
              />
              {error === undefined ? undefined : (
                <p id={errorId} className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          );
        }}
      </group.Field>
    );
  },
});
```

`withFieldGroup` の `props` に渡す `defaultProps` は型を与えるだけで、ファイルの先頭に export せずに置く。

## 対応するテスト

feature の component は、それぞれのテストファイルを持たず、使う画面のテストで確かめる（[feature の画面](feature-page.md#対応するテスト)）。
role と label で操作し、表示の変化、送った要求、読み上げの領域の文言を確かめる（[観点ごとのテスト](../test-strategy.md#観点ごとのテスト)）。
coverage のファイルごとの下限は component にもかかる（[coverage](../testing.md#coverage)）。

次は、`MembersTable` の役割の選択を確かめる `features/tenancy/pages/tenant-members-page.test.tsx` のテストである（抜粋）。

```tsx
  it("役割を選ぶと、一覧で読んだ lockNo と選んだ役割を送り、変更を通知する", async () => {
    const sent: unknown[] = [];
    server.use(
      getListTenantMembersMockHandler(members),
      http.put(memberPath, async ({ request }) => {
        sent.push(await request.json());
        return new HttpResponse(undefined, { status: 204 });
      }),
    );
    const { user } = await renderRoute("/members");

    await user.selectOptions(
      await screen.findByRole("combobox", { name: `利用者 ${memberId} の役割` }),
      "ADMIN",
    );

    await expect(screen.findByText("役割を変更しました。")).resolves.toBeTruthy();
    expect(sent).toStrictEqual([{ role: "ADMIN", lockNo: 3 }]);
  });
```

## アンチパターン

- 業務の判定を component に埋め込む。
  React の state を使わない判定は、[feature の module](feature-module.md) の関数にする。
- 補足の欄でない component が、suspense なしの生成 Hook で画面の主な内容を読み、Loading と Error を自分で出す。
- 区分値の表示名を component ごとに分岐で書く。
- `<Link><Button /></Link>` のように link と button を入れ子にする。
- `` `pl-${depth}` `` のように値から class 名を組み立てる。
- button、label、table の代わりに `div` と ARIA を使う。
- 他の component の内部の構造に依存する。
- 入力の誤りを理由に、送信の button を `disabled` にする。

## 作成時のチェックリスト

- [ ] `features/<feature>/components/` に置き、名前を業務か役割を表す PascalCase にする。［自分で点検］
- [ ] ファイル名を component の名前の kebab-case にする。［Oxlint で検査：unicorn/filename-case（名前との一致は自分で点検）］
- [ ] component をアロー関数で書き、一つのファイルに一つだけ書く。［Oxlint で検査：func-style、function-style/arrow-only、react/function-component-definition、react/no-multi-comp］
- [ ] component 以外を export しない。［Oxlint で検査：react/only-export-components］
- [ ] data と操作を props で受け、event を受ける props を `on` で始める。［自分で点検］
- [ ] props を引数で分割代入し、props の型を引数に型の literal で書く。［Oxlint で検査：component-props/no-props-parameter、component-props/inline-props-type］
- [ ] boolean の props を `is`、`has`、`can`、`should` で始める。［Oxlint で検査：component-props/boolean-prop-name］
- [ ] component の中で定義する event handler を `handle<操作>` と名付ける。［自分で点検］
- [ ] 補足の欄の例外を除き、取得を画面に任せる。［自分で点検］
- [ ] 文言を JSX に直接書かず、catalog の key を `t` で引く。［JSX の子は Oxlint で検査：react/jsx-no-literals。属性の文言は自分で点検］
- [ ] 区分値の表示名を feature の module か catalog の key の対応で引く。［自分で点検］
- [ ] link と button を入れ子にしない。［Oxlint で検査：ui-composition/no-button-in-link］
- [ ] class 名を値から組み立てない。［Oxlint で検査：tailwind-classes/no-dynamic-class-name］
- [ ] `@frontend/ui` の部品に、部品が持つ見た目の class を渡さない。［Oxlint で検査：shadcn/no-restyle］
- [ ] native の要素と属性で意味を表し、入力欄に `label`、入力の条件の属性、`aria-invalid` と `aria-describedby` を付ける。［自分で点検］
- [ ] Effect を使わない。［Oxlint で検査：react-rules/no-effect］
- [ ] route、Base UI、テスト用の部品、テレメトリの SDK を import しない。［Oxlint で検査：no-restricted-imports］
- [ ] 他の feature を import しない。［Oxlint で検査：feature-boundaries/no-cross-feature-import］
- [ ] 使う画面のテストで、role と label から操作して確かめる。［`data-testid` を使わないことは Oxlint で検査：test-queries/no-test-id。操作の仕方と確かめる観点は自分で点検］
