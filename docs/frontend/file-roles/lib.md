---
type: Convention
title: ファイルの役割：lib
description: frontend/apps/web/src/lib に置く、component を持たない feature 非依存の関数と型（操作の結果の通知、テレメトリ、配色）の定義、置き場所と命名、必須の記述、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。複数の feature が使う関数を lib に置くか決めるとき、通知やテレメトリの関数を変えるときに読む。
tags: [convention, frontend, file-role]
---

# ファイルの役割：lib

lib は、アプリの依存の最下層に置く、component を持たない feature 非依存の関数と型であり、`frontend/apps/web/src/lib/` に置く。
lib は components、feature、route を import せず、テレメトリの SDK は `lib/telemetry.ts` だけが呼ぶ。
今あるのは、操作の結果の通知を作って出す `notice.ts`、テーブル画面のページ送りの文言の `pagination-labels.ts`、テーブル画面の一覧の `page` の search parameter の `page-search.ts`、テレメトリの `telemetry.ts` と `telemetry-sanitize.ts`、配色の `theme.ts` である。
置き場所の決定理由は [ADR-032](../../adr/ADR-032-organize-frontend-by-business-feature.md) に、テレメトリの決定は [ADR-068](../../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md) に示す。

## 定義

feature によらず使う処理には、描画を持たないものがある。
**lib** は、その処理を React の state を使わない通常の関数と型にして置く場所である。
今のファイルと役割は次のとおりである。

- **`notice.ts`**：`mutate` に渡す callback を作り、通知を Toast で出す `noticeCallbacks` と、`ApiProblemError` から失敗の見出しと説明を作る `failureNotice`。
  使い方は[操作の結果の通知](../routing-and-state.md#操作の結果の通知)にある。
- **`pagination-labels.ts`**：catalog の `pagination.*` から、`DataTable` の `labels` を作る `paginationLabels`（[テーブル画面のページング](../table-screens.md#datatable)）。
- **`page-search.ts`**：生成の `page` から、route の `validateSearch` に渡す schema を作る `pageSearch`。
  検査に通らない `page` を 1 ページ目にし、int32 の上限を足す（[不正な値](../url-design.md#不正な値)）。
  テーブル画面の規約がこの関数を指すので、一覧が一つの間も lib に置く。
- **`telemetry.ts`**：Faro Web SDK を呼ぶ唯一のファイル。
  初期化の `initTelemetry`、画面遷移の `bindRouterTelemetry`、例外の `reportCaughtError`、ログアウトの前の `resetTelemetrySession` を持つ。
- **`telemetry-sanitize.ts`**：SDK に依存しない `beforeSend` の縮約。
  `telemetry.ts` だけが呼ぶ。
- **`theme.ts`**：配色の選択を localStorage の `theme` に読み書きし、`<html>` に `light` か `dark` の class を付ける（[ダークモード](../dark-mode.md)）。
  起動時の `initTheme`、選択の `chooseTheme`、`useSyncExternalStore` に渡す `subscribeTheme` と `getTheme` を持つ。
  `main.tsx` と Storybook の `preview.tsx` が `initTheme` を、[アプリの共有component](shared-component.md)の `ThemeToggle` がほかの関数を呼ぶ。

lib はアプリの共有componentではない。
描画は components に置き、lib は components を参照しない。
特定の feature の業務語彙に属す関数は、その feature に置く（入力検証の 400 を入力欄の誤りに振り分ける関数は、form を持つ feature の `notice.ts`）。
feature の中のコードを lib へ移す条件は[共有コード](../architecture.md#共有コード)に従う。

## 置き場所と命名

- `frontend/apps/web/src/lib/` の直下に置き、ファイル名を kebab-case にする。
  今のファイル名は用途の名前である（`notice.ts`、`telemetry.ts`）。
- テストは対象と同じディレクトリに `<名前>.test.ts` で置く。
- テレメトリでは、SDK に依存しない処理を SDK を呼ぶファイルと分ける（`telemetry-sanitize.ts`）。
  理由は [ADR-068](../../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md) に示す。

## 必須の記述

- React の state を使わない通常の関数にし、アロー関数で書く（[React Hooksと状態](../routing-and-state.md#react-hooksと状態)）。
  catalog の文言が要る関数は、i18next の `TFunction` の `t` を引数で受け取る（`failureNotice(t, error, descriptions)`）。
- 通知に `error.message` と Problem Details の `detail` を入れない。
  backend の `title` を見出しに、操作ごとの catalog の文を説明にし、2 つを連結しない（[操作の結果の通知](../routing-and-state.md#操作の結果の通知)）。
- 分岐は `ApiProblemError` の `status` と `problem.type` で行い、`title` と `detail` の文字列で分岐しない。
- テレメトリの SDK は、ビルド時の定数 `__TELEMETRY_ENABLED__` が真のときだけ動的 import で読み込む。
  既定の無効のビルドには SDK が入らない。
- テレメトリの送信と初期化の失敗で、描画、画面遷移、ログアウトを止めない。

## 依存してよいもの、してはいけないもの

- **依存してよいもの**：同じ lib のファイル、ブラウザの標準の API、型としての i18next の `TFunction`、型としての `@frontend/ui/data-table` の `DataTableLabels`、`zod`（`lib/page-search.ts` だけ）。
  `lib/telemetry.ts` だけは `@grafana/faro-web-sdk` に依存してよい。
  `lib/notice.ts` だけは `@frontend/ui/toast` に依存してよい。
- **依存してはいけないもの**：`@/components/**`、`@/features/**`、`@/routes/**`、`@/routeTree.gen`、`@base-ui/**`、テスト用部品、`lib/telemetry.ts` の外からの `@grafana/*`、global の `fetch` と `XMLHttpRequest`。

ファイルの範囲ごとの禁止の一覧は[ファイルの範囲ごとの制限](../lint-config.md#ファイルの範囲ごとの制限)にある。
テストファイルと `src/testing/` では、テスト用部品と層の import の禁止が外れる。

`notice.ts` は `@frontend/api/api-error` の `ApiProblemError` と `isTenantMismatch`、`@frontend/api/unauthorized-redirect` の `isLeavingOnUnauthorized` を import している。
[依存方向](../architecture.md#依存方向)は lib から `@frontend/api` への向きを図に定めておらず、lint はこの向きを止めていない。

## 最小の例と典型的な例

最小の例は、失敗の status を取り出す `problemStatus` である（`frontend/apps/web/src/lib/notice.ts`）。

```ts
const problemStatus = (error: unknown): number | undefined =>
  error instanceof ApiProblemError ? error.status : undefined;
```

典型的な例は、操作の失敗を通知にする `failureNotice` である（`frontend/apps/web/src/lib/notice.ts`）。
同じ Idempotency-Key の処理中の 409 は操作によらない説明を、404、409、422 は backend の `title` と操作ごとの説明を、それ以外は一般の見出しと説明を返す。

```ts
/**
 * 操作ごとの失敗の説明。
 * conflict は書き忘れを型の誤りにするため省略できない。409 を返さない操作と、409 を呼び出し側で先に扱う場合だけ、明示して undefined を渡す。
 * notFound は、404 を操作の失敗として扱う画面だけが渡す。渡さない画面の 404 は一般の失敗になる。
 */
interface FailureDescriptions {
  conflict: string | undefined;
  unprocessable: string;
  notFound?: string;
}

/**
 * 404 と 409 と 422 は操作ごとの説明を、それ以外は一般の失敗を通知にする。
 * 同じ Idempotency-Key の処理中の 409 は、自動の再試行を使い切った後に届くので、操作によらない説明にする（ADR-126）。
 * 入力検証の 400 は扱わないので、form のある画面では、入力欄の誤りに振り分ける feature の関数を使う。
 */
export const failureNotice = (
  t: TFunction,
  error: unknown,
  descriptions: FailureDescriptions,
): Notice => {
  if (isIdempotencyKeyInProgress(error)) {
    return problemNotice(t, error, t("notice.inProgress"));
  }
  const status = problemStatus(error);
  if (status === 404 && descriptions.notFound !== undefined) {
    return problemNotice(t, error, descriptions.notFound);
  }
  if (status === 409 && descriptions.conflict !== undefined) {
    return problemNotice(t, error, descriptions.conflict);
  }
  if (status === 422) {
    return problemNotice(t, error, descriptions.unprocessable);
  }
  // error.message と detail は内部情報を含みうるため出さない。
  return {
    heading: t("notice.generalTitle"),
    description: t("notice.generalFailure"),
  };
};
```

テレメトリの関数は、SDK を待つ間も呼び出し側を止めない（`frontend/apps/web/src/lib/telemetry.ts`）。

```ts
export const reportCaughtError = (error: unknown): void => {
  if (!(error instanceof Error) || reported.has(error) || sendingSuppressed) {
    return;
  }
  reported.add(error);
  void (async () => {
    const faro = await faroReady;
    faro?.api.pushError(error);
  })();
};
```

## 対応するテスト

Node 環境の unit test を対象と同じディレクトリに置く。
隣に `.test.ts` を置かないときの扱いは[観点ごとのテスト](../test-strategy.md#観点ごとのテスト)にある。

- catalog の文言が要るテストは、`src/testing/catalog-i18n.ts` の `t` を使う。
  `@/i18n` は `document` を使うため、Node のテストでは catalog だけを読んだ instance を使う。
- `notice.test.ts` は、status ごとに通知の見出しと説明を確かめ、500 の `detail` を出さないことと、`conflict` の渡し忘れが型エラーになること（`@ts-expect-error`）も確かめる。
- `noticeCallbacks` は Node のテストを持たない。
  ルートの `Toaster` まで描画する画面のテスト（`features/tenancy/pages/tenant-members-page.test.tsx`）が、通知を読む。
  失敗の通知は `src/testing/notice.ts` の `findFailureNotice` で、見える通知を読む。
- テレメトリのテストは、`replaceTelemetryForTesting` で SDK の送り先を差し替え、`vi.mock` を使わない。
- `theme.test.ts` は `document` と `localStorage` を使うので jsdom で流し、`matchMedia` を `vi.stubGlobal` で差し替えて OS の設定の変化を起こす。

次は `frontend/apps/web/src/lib/notice.test.ts` の 500 のテストである。

```ts
  it("サーバーの内部の失敗は、サーバーが返した見出しと詳細を出さず、一般の見出しと説明だけを出す", () => {
    const error = new ApiProblemError(500, {
      type: "about:blank",
      title: "Internal Server Error",
      status: 500,
      detail: "SQLException: relation orders",
    });

    expect(failureNotice(t, error, descriptions)).toStrictEqual(general);
  });
```

## アンチパターン

- 一つの feature だけが使う関数や、feature の業務語彙に属す関数を lib に置く。
- lib に component を置く、または components を import する。
- 通知に `error.message` か `detail` を入れる。
  内部情報が利用者に見える。
- `title` と catalog の文言を 1 つの文字列に連結する。
- `title` や `detail` の文字列で分岐する。
- feature、route、component から `@grafana/*` を呼ぶ。
- テレメトリの失敗を呼び出し側へ投げ、画面遷移やログアウトを止める。

## 作成時のチェックリスト

- [ ] 特定の feature の業務語彙に属さない。feature 以外（`main.tsx`、`components/`）だけが使うときも、描画を持たなければ lib に置く。［自分で点検］
- [ ] component を置かず、React の state を使わない通常の関数にする。［自分で点検］
- [ ] ファイル名を kebab-case にする。［Oxlint で検査：unicorn/filename-case］
- [ ] 関数をアロー関数で書く。［Oxlint で検査：func-style、function-style/arrow-only］
- [ ] components、feature、route、route tree、Base UI、テスト用部品を import しない。［Oxlint で検査：no-restricted-imports］
- [ ] `@grafana/*` を `lib/telemetry.ts` の外で import しない。［Oxlint で検査：no-restricted-imports］
- [ ] `fetch` と `XMLHttpRequest` を使わない。［Oxlint で検査：no-restricted-globals、no-restricted-properties］
- [ ] 通知に `error.message` と `detail` を入れない。［自分で点検］
- [ ] `title` と catalog の文言を連結せず、分岐を `status` と `problem.type` で行う。［自分で点検］
- [ ] テレメトリの SDK は、ビルド時の定数が真のときだけ動的 import で読み込む。［自分で点検］
- [ ] テレメトリの失敗で、描画、画面遷移、ログアウトを止めない。［自分で点検］
- [ ] Node 環境の unit test を対象と同じディレクトリに置く。［配置の検査：frontend/lint/feature-layout.test.js（隣の `.test.ts` があることだけ。Node 環境かは自分で点検）］
- [ ] テストで `vi.mock` と `vi.doMock` を使わない。［Oxlint で検査：vitest/no-restricted-vi-methods］
