---
type: Convention
title: ファイルの役割：feature の module
description: features/<feature>/ 直下に置く、React を使わない型、定数、関数の module（区分値の表示名、失敗の振り分け）の定義、置き場所と命名、区分値の表示名と失敗の振り分けの書き方、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。画面、component、Hook、route が共有する業務の関数を書くときに読む。
tags: [convention, frontend, file-role]
---

# ファイルの役割：feature の module

feature の module は、feature の画面、component、Hook、route が共有する、React を使わない型、定数、関数を、一つの関心ごとにまとめた `features/<feature>/<関心>.ts` である。
文言が要る関数は `t` を引数で受け、Hook を呼ばない。
Node 環境の unit test で確かめる。

## 定義

React の state を使わない処理を component や Hook に書くと、業務の判定が描画と混ざり、Node のテストで確かめられない。
**feature の module** は、一つの業務機能に属し、React を使わない型、定数、純粋関数を、関心ごとに分けて持つファイルである（[React Hooksと状態](../routing-and-state.md#react-hooksと状態)）。
例えば、区分値の値の一覧と表示名、loader と画面が共有する一覧の取得の引数、入力検証の 400 を入力欄の誤りに写す関数を置く。
今のアプリの feature の module は、所属の一覧の取得の引数を組み、route の search parameter の schema を持つ `features/tenancy/member-list.ts` である。
この文書のほかの例は架空の品目の feature（`features/items/`）で書く。

feature の直下の `.ts` でも、入力 schema の `schemas.ts` は [feature の入力 schema](feature-schema.md)、TanStack Form の `form.ts` は [feature の form の組み立て](feature-form.md)の役割である。
query の合成は、手書きの query options を置く `queries.ts` を作らず、[feature の Hook](feature-hook.md) で生成 Hook を組み合わせる（[ルーティング](../routing-and-state.md#ルーティング)）。
複数の feature が使う関数は feature の module にせず、`src/lib/` に置く（[共有コード](../architecture.md#共有コード)）。

## 置き場所と命名

- `frontend/apps/web/src/features/<feature>/` の直下に置く。
- ファイル名は、扱う関心を表す名詞の kebab-case にする（`item-status.ts`、`server-errors.ts`）。
  `utils` や `helpers` のように、所属を判断できない語を使わない（[命名](../component-design.md#命名)）。
- テストはファイルの隣に `<関心>.test.ts` で置く（`item-status.test.ts`）。

## 必須の記述

- 関数はアロー関数で書き、named export にする。
- 文言が要る関数は、i18next の `TFunction` を最初の引数 `t` で受ける（`itemStatusLabel(t, status)`）。
- 戻り値は文字列、入力欄ごとの誤りのような data にし、JSX を返さない。
- 区分値の表示名は、catalog の key の対応を `as const satisfies Record<区分値, string>` で書き、対応にない値はコード値をそのまま返す（[区分値の表示](../component-design.md#区分値の表示)）。
- 失敗の判定は、`ApiProblemError` の `status` と Problem Details の `type` で行う。
  `title` と `detail` の文字列で分岐しない（[分岐と文言](../update-conflicts.md#分岐と文言)）。
- Problem Details の本文は Zod で検証しない（[transportとruntime検証](../api-client-orval.md#transportとruntime検証)）。
- loader と画面が同じ query key を作るための引数の組み立ては、この module に置き、両方から呼ぶ（`features/tenancy/member-list.ts` の `listTenantMembersParams`）。
- 一覧の route の search parameter の schema は、生成の schema の `page` に足りない範囲と `.catch` を足し、この module に置く（`listTenantMembersSearch`）。

## 依存してよいもの、してはいけないもの

- **依存してよいもの**：`@frontend/api/models` の型、`@frontend/api/zod/<tag>/<tag>.zod` の生成 schema と `zod`、`@frontend/api/api-error` の `ApiProblemError`、i18next の `TFunction` の型、`@/lib/`、同じ feature の module。
- **依存してはいけないもの**：`react`、`react-i18next`、`@tanstack/react-*`、`@frontend/ui`、`lucide-react`（Hook と JSX）、同じ feature の画面、component、Hook、`@/routes/**` と `@/routeTree.gen`、他の feature、テスト用の部品、テレメトリの SDK、global の `fetch` と `XMLHttpRequest`。

## 最小の例と典型的な例

最小の例は、区分値を扱う `features/items/item-status.ts` である。
生成型の `status` が `string` なので、値の一覧と catalog の key の対応をここに置く。

```ts
import type { TFunction } from "i18next";

export const itemStatuses = ["ACTIVE", "ARCHIVED"] as const;
export type ItemStatus = (typeof itemStatuses)[number];

// 生成型の status は string なので、表示名の catalog の key をここで対応づける。
const itemStatusLabels = {
  ACTIVE: "items.status.active",
  ARCHIVED: "items.status.archived",
} as const satisfies Record<ItemStatus, string>;

export const isItemStatus = (value: string | null | undefined): value is ItemStatus =>
  typeof value === "string" && Object.hasOwn(itemStatusLabels, value);

/** 対応にない値はコード値をそのまま返す。 */
export const itemStatusLabel = (t: TFunction, status: string): string =>
  isItemStatus(status) ? t(itemStatusLabels[status]) : status;
```

典型的な例は、入力検証の 400 を入力欄の誤りに写す `server-errors.ts` である。
400 でない失敗は、Hook が `@/lib/notice` の `noticeCallbacks` の `onError` に渡す（[操作の結果の通知](../routing-and-state.md#操作の結果の通知)）。
判定は `ApiProblemError` の `status` と Problem Details の `type` で行い、`ValidationProblem` の `errors` の `pointer` を入力欄の名前に対応づける。

## 対応するテスト

feature の module は、隣に置いた Node 環境の unit test で確かめる。
隣に `.test.ts` を置かないときの扱いは[観点ごとのテスト](../test-strategy.md#観点ごとのテスト)にある。
jsdom の指定（`/* @vitest-environment jsdom */`）を書かず、`t` は catalog だけを読んだ `@/testing/catalog-i18n` から使う。
期待する文言は catalog の日本語で書く。

```ts
import { describe, expect, it } from "vite-plus/test";

import { t } from "@/testing/catalog-i18n";

import { itemStatusLabel } from "./item-status";

describe("品目の状態の表示名", () => {
  it("対応にある値は catalog の文言に、対応にない値はコード値のままにする", () => {
    expect(itemStatusLabel(t, "ACTIVE")).toBe("有効");
    expect(itemStatusLabel(t, "UNKNOWN")).toBe("UNKNOWN");
  });
});
```

## アンチパターン

- 業務の判定や表示名の対応を、component や Hook の中に書く。
- module の関数の中で `useTranslation` を呼ぶ。
  Hook を呼ぶ関数になり、条件分岐の中や Node のテストから呼べなくなる。
- 区分値の表示名を、対応表ではなく分岐で書く。
  値を足したときに、catalog の key の足し忘れを型で検出できない。
- `utils.ts` のような名前で、関心の異なる関数を一つのファイルに集める。
- 利用箇所が一つの feature だけの関数を、将来の再利用を見込んで `src/lib/` に移す。
- Problem Details の `title` や `detail` の文字列で分岐する。

## 作成時のチェックリスト

- [ ] `features/<feature>/` の直下に、関心を表す名詞の名前の `.ts` で置く。直下に `.tsx` は置かない。［配置の検査：frontend/lint/feature-layout.test.js（名前は自分で点検）］
- [ ] ファイル名を kebab-case にする。［Oxlint で検査：unicorn/filename-case］
- [ ] 関数をアロー関数で書く。［Oxlint で検査：func-style、function-style/arrow-only］
- [ ] Hook を呼ばず、文言が要る関数は `t` を引数で受ける。［Oxlint で検査：react/rules-of-hooks（`t` の受け方は自分で点検）］
- [ ] `react`、`react-i18next`、`@tanstack/react-*`、`@frontend/ui`、`lucide-react`、同じ feature の画面、component、Hook に依存しない（alias と `./` の両方）。［Oxlint で検査：no-restricted-imports。React に依存する新しい package は自分で点検］
- [ ] 区分値の表示名を `as const satisfies Record<区分値, string>` の対応で書き、対応にない値はコード値を返す。［自分で点検］
- [ ] 失敗の判定を `status` と Problem Details の `type` で行う。［自分で点検］
- [ ] catalog に存在する key だけを `t` に渡す。［型検査で検査：i18next.d.ts の CustomTypeOptions］
- [ ] 他の feature を import しない。［Oxlint で検査：feature-boundaries/no-cross-feature-import］
- [ ] route、テスト用の部品、テレメトリの SDK を import しない。［Oxlint で検査：no-restricted-imports］
- [ ] `../` で親の directory から import しない。［Oxlint で検査：import/no-relative-parent-imports］
- [ ] Node 環境の unit test を隣に置き、`t` を `@/testing/catalog-i18n` から使う。［配置の検査：frontend/lint/feature-layout.test.js（隣の `.test.ts` があることだけ。`t` の使い方は自分で点検）］
