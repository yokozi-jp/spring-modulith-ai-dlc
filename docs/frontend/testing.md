---
type: Convention
title: フロントエンドのテストと検証
description: フロントエンドテストの配置、実行環境、利用者から見える期待、クエリと待ち方と差し替えてよい境界などの書き方、API境界、状態遷移、coverage、生成物の再生成と検査を定める規約であり、テストを書くとき、生成物を更新するときに読む。
tags: [convention, frontend, testing]
---

# フロントエンドのテストと検証

テストは対象ファイルへ併置し、利用者から見える結果をTesting Libraryとuser-eventで検証する。
APIを使うcomponent testはMSWでHTTP境界を置き換え、`vi.mock`でmoduleを差し替えない。
画面が提供する状態遷移を検証し、手書きproduction sourceの全体とファイルごとのcoverageの下限を維持する。

## 配置と実行環境

テストは検証対象のファイルへ併置する。

複数のテストで使う準備のコードは、[フロントエンドアーキテクチャ](architecture.md#テストの置き場所)に従い `src/testing/` に置く。

Vitestの`setupFiles`（`apps/web`は`src/testing/each-test.ts`）は、全テストでTesting Libraryの待つ上限の設定、`@testing-library/jest-dom/vitest`のmatcherの登録、MSWのserver（`src/testing/msw.ts`）の起動を行い、各テストの後に`cleanup`、handlerの初期化、mockとglobalと環境変数のstubの復元、fake timerの解除、テレメトリの差し替えの解除、`sessionStorage`の消去、文書が最初に見たテナントのID（`@frontend/api/expected-tenant`）の消去、localeの`ja`への初期化を行う。
テストで`configure`を呼ばず、`each-test.ts`と同じ後片付けも書かない。
jsdomは`matchMedia`を持たないので、`each-test.ts`が常に広い画面（`width < 48rem`でない）として答える。
狭い画面を確かめるテストだけが、`vi.stubGlobal("matchMedia", ...)`で差し替える（`packages/ui/src/sidebar.test.tsx`）。
HTTPはOrvalが生成したMSW handlerを使い、生成handlerがない境界（`apiFetch`のtransportの検査など）だけ、テストの中で`server.use()`に手書きのhandlerを渡す。
routeの描画は`src/testing/render-route.tsx`の`renderRoute`を使い、`main.tsx`と同じproviderとrouterの既定値で、最初のloaderを終えてから描画する。
テスト用のrouteの木は、同じファイルの`renderRouter`に渡して同じように描画する。

純粋関数はNode環境で検証し、DOMを必要とするcomponent testだけにjsdomを使う。
`packages/ui`のテストは、server renderの出力とresolveで足りる部品（`button.test.tsx`など）はNode環境で確かめ、操作が要る部品（`sidebar.test.tsx`）だけjsdomとTesting Libraryを使う。
`packages/ui`の`setupFiles`は`src/testing/each-test.ts`で、各テストの後に`cleanup`、mockとglobalのstubの復元を行う。
`packages/ui`のテストはReact Compilerなしで走り、`apps/web`のようにCompilerを有効にしたテストは行わない。

## 準備と後片付け

テストのファイルに hook（`beforeEach`、`afterEach`、`beforeAll`、`afterAll`）を書かない（[ADR-146](../adr/ADR-146-ban-test-hooks-and-share-setup-in-each-test-file.md)）。
準備と後片付けは、役割ごとに次の場所に置く。Vitest と Playwright で同じ表である。

| 役割                 | Vitest                                    | Playwright                                                            |
| -------------------- | ----------------------------------------- | --------------------------------------------------------------------- |
| 実行の最初に 1 回    | 使わない                                  | `*.setup.ts`（setup project）                                         |
| 全テストの前後に毎回 | `src/testing/each-test.ts`（setupFiles）  | `e2e/support/each-test.ts`（`auto: true` の fixture）                 |
| 1 つのテストの準備   | テストの最初で呼ぶ `prepare` で始まる関数 | テストの最初で呼ぶ `prepare` で始まる関数か、`fixtures.ts` の fixture |

ファイルの直下で書き換える状態（`let`）を持たない。

- 1 つのテストの準備は、`prepare<対象>()`（`prepareMembers()` など）としてファイルの直下に置き、テストの最初の文で呼ぶ。
  準備が作った値は、ファイルの変数に入れず、戻り値で返す。
- `prepare` の関数が `each-test.ts` にない後片付けを要するときは、関数の中で `onTestFinished` に登録する。
- `vitest/no-hooks` と `vitest/require-hook` が、テストのファイルと `src/testing/` の補助で hook とファイルの直下の処理を禁止する。`each-test.ts` だけが外れる。
- `vitest/require-hook` の文言は hook へ移すよう促すが、hook ではなく `prepare` の関数へ移す。
- 複数のテストのファイルが使う `prepare` の関数は、`src/testing/` に置く（`prepare<画面>Screen` など）。
- E2E の追加の規則は[E2Eテストの方針と書き方](../e2e/testing-strategy.md#準備と後片付け)にある。

## 利用者視点の期待

利用者操作ではTesting Libraryのroleとlabelから対象を見つけ、user-eventでclick、keyboard入力、focusを実行する。

componentの内部state、Hookの呼出回数、CSS classだけを主要な期待値にせず、利用者から見える結果を検証する。

## 書き方

- **実行環境の指定**：jsdomを使うテストは、ファイルの先頭に`/* @vitest-environment jsdom */`を書く。
- **クエリ**：role、label、placeholder、text、display valueの順に選び、`container.querySelector`は使わない。
  `data-testid`の属性と`*ByTestId`のクエリは使わない。
  Oxlintの`test-queries/no-test-id`が禁止する（[フロントエンドのLint設定](lint-config.md#ファイルの範囲ごとの制限)）。
- **focusとdisabled**：focusは`toHaveFocus()`、無効は`toBeDisabled()`で検査し、`document.activeElement`を直接比べない。
  matcherは`@testing-library/jest-dom`が`each-test.ts`で登録する。
- **user-event**：renderの前に`userEvent.setup()`を呼び、返ったinstanceで操作する。
- **非同期の待ち**：DOMの変化は、Testing Libraryの`findBy`か`waitFor`で待つ。
  mockの呼出などDOM以外の値は、`expect.poll`で待つ。
  `setTimeout`などの固定時間、`vi.waitFor`、`vi.waitUntil`では待たない。
  `vi.waitFor`と`vi.waitUntil`はOxlintの`vitest/no-restricted-vi-methods`が禁止する（[フロントエンドのLint設定](lint-config.md#例外と調整)）。
- **処理の一時停止**：MSWのhandlerかroute loaderをテストが解放するまで止めるときは、`createGate`を使う。
  `createGate`は`src/testing/gate.ts`にある。
  止める側で`promise`を待ち、テストから`release`を呼ぶ。
- **待つ上限**：`findBy`、`waitFor`、`expect.poll`の呼出に`timeout`を書かない。
  上限は`apps/web/vite.config.ts`の`asyncWaitTimeoutMs`が一括して決める。
- **`expect.poll`で扱えないmatcher**：`toThrow`は、対象のPromiseを直接awaitして検証する（例：`await expect(p).rejects.toThrow()`）。
- **snapshot**：snapshotのmatcherを使わず、利用者に見える値を、`toStrictEqual`、`toHaveTextContent`、`toHaveAccessibleName`で確かめる。
  Oxlintの`vitest/no-restricted-matchers`が禁止し、対象のmatcherは[フロントエンドのLint設定](lint-config.md#例外と調整)にある。
- **Testing Libraryの`waitFor`のcallback**：assertionを一つだけ置き、clickなどの副作用を置かない。
- **差し替えてよい境界**：HTTPはMSW、globalは`vi.spyOn`か`vi.stubGlobal`、時刻はfake timerで置き換え、`vi.mock`と`vi.doMock`でmoduleを差し替えない。
  `vi.mock`と`vi.doMock`はOxlintの`vitest/no-restricted-vi-methods`が禁止する。
- **テスト名**：利用者から見える振る舞いを日本語で書き、関数名やstate名を書かない。
  `it`、`test`、`describe`のtitleに日本語を1文字は含めることを、Oxlintの`vitest/valid-title`の`mustMatch`が検査する。
  `describe`だけは、コードの名前をそのまま指す、空白を含まない1語のtitle（`resolveLocale`など）を許す。
  titleは「〜する」「〜を返す」のように振る舞いを言い切る形で書き、「〜こと」で終えない。
  `it`と`test`のtitleが「こと」で終わると、Oxlintの`vitest/valid-title`の`mustNotMatch`が報告する。
- **Testing Libraryの規則**：`apps/*/src`の`*.test.ts(x)`と`src/testing/`は、`eslint-plugin-testing-library`の規則をerrorで適用する（理由は[Lintとテストのリファレンス](../tooling/lint-and-test.md#フロントエンド)）。
  `container`や`closest`によるNodeの探索、`render`の戻り値の`container`、`waitFor`の中の副作用や複数のassertionを禁止する。
- **jsdomの補い（stub）**：jsdomに無いAPIを補うstubは、`scrollTo`の1種だけである（`src/testing/render-route.tsx`）。
  `ResizeObserver`や`getBoundingClientRect`などを足して3種を超えたら、Vitest Browser ModeをADRで判断する。
  それまでは入れない。
- **不安定なテスト**：Vitestの`retry`で隠さず、同じ変更で直すか削除し、`skip`で残さない。
- **テストを弱める記述**：次の5規則がerrorで禁止する。
  - `vitest/no-focused-tests`：`.only`を禁止する。
  - `vitest/no-disabled-tests`：`.skip`を禁止する。
  - `vitest/expect-expect`：`expect`のないテストを禁止する。
  - `vitest/no-conditional-expect`：分岐や`catch`の中の`expect`を禁止する。
  - `vitest/valid-expect`：matcherのない`expect`を禁止する。

  `frontend/vite.config.ts`の`lint.rules`、`.test.ts`と`.test.tsx`のoverride、`packages/ui`のoverrideで5規則を`off`にすると、`frontend/lint/lint-config.test.js`が落ちる。
  `apps/*/e2e/**`はfixtureの対象外で、そのoverrideで5規則を外しても検出しない。
  `assertFunctionNames`のようなoptionで効果を弱める変更も検出しない。

## API境界

APIを使うcomponent testではOrval生成関数をmodule mockで置き換えず、MSWでHTTP境界を置き換える。

Orvalが生成するMSW handlerで契約を表現できる場合は、それを使って手書きhandlerとの重複を避ける。

## 状態遷移

route loaderとTanStack Queryを組み合わせた画面では、loading、success、empty、error、再試行のうち、その画面が利用者へ提供する状態を検証する。

## coverage

起動処理、test、型宣言、自動生成されたroute tree、Orval生成物を除く手書きproduction source全体をcoverage対象にする。

全体でbranch 88%とline 95%、ファイルごとにbranch 60%とline 65%を維持する。
計測する分岐や行がないファイルは、Vitestが100%と数えるので、ファイルごとの下限で落ちない。
下限の値の根拠は[ADR-076](../adr/ADR-076-run-mutation-tests-per-change-and-tighten-coverage-gates.md)を参照する。

coverageはReact Compilerを外して測る。
Compilerが足すmemoの分岐を分母に入れないためである。
テストの実行はCompilerを有効にしたまま別に行い、`task fe-coverage`が両方を実行する。
理由は[ADR-078](../adr/ADR-078-measure-frontend-coverage-without-react-compiler.md)を参照する。

coverageは検証していないコードを見つけるために使い、数値そのものを目標にしない。
coverageを上げるためだけのテストは書かない。
テストで到達しない分岐は、削除するか、利用者から見える振る舞いとして検証する。
`/* v8 ignore */`は生成物に相当するコードだけに使い、理由をコメントで添える。

生成物そのものではなく、生成物を利用する手書きコードの挙動を検証する。

coverageの対象と基準を含むテスト基盤の判断理由は[ADR-027](../adr/ADR-027-adopt-frontend-testing-stack.md)を参照する。

## 生成物

生成物は生成元を変更して再生成し、手で書き換えない。

| 生成物                                   | 生成元                                       | 再生成                                                                  |
| ---------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------- |
| `frontend/apps/web/src/routeTree.gen.ts` | `frontend/apps/web/src/routes/` のroute file | `cd frontend/apps/web && vp build`、または `task fe-dev` を起動しておく |
| `openapi/openapi.yaml`                   | ControllerとDTOのJavadoc、`OpenApiConfig`    | `task api-gen`（[APIを変更する](../web-api/runbook-api-change.md)）     |
| `frontend/packages/api/src/generated/**` | `openapi/openapi.yaml` とOrval設定           | `task api-gen`（契約から）、`task api-client-gen`（Orval設定だけ）      |

エージェントによる生成物への書き込みを止めるKiroのフックの説明は、[Kiroのフック](../agents/kiro-hooks.md)にある。

フックを通らない書き換えは、`task fe-route-tree-check` が最終的に検出する。
このTaskは `apps/web` の `vp build` で `routeTree.gen.ts` を再生成し、コミット済みの内容と差分があれば失敗する。
Frontend CIもこのTaskを実行する。
契約と生成clientでは、`task be-openapi-check`と`task api-client-check`が同じ役割を持ち、Backend CIとFrontend CIが実行する。

## 検査

実行するTaskと検査範囲は[Lintとテストのリファレンス](../tooling/lint-and-test.md#フロントエンド)を参照する。

## 関連資料

- [フロントエンドのルーティングと状態管理](routing-and-state.md)
- [OrvalとAPI境界](api-client-orval.md)
- [ADR-027: Frontendのテスト基盤を標準化する](../adr/ADR-027-adopt-frontend-testing-stack.md)
- [Testing Library: Guiding Principles](https://testing-library.com/docs/guiding-principles)
- [Testing Library: Queries priority](https://testing-library.com/docs/queries/about#priority)
- [user-event: Intro](https://testing-library.com/docs/user-event/intro)
- [Kent C. Dodds: Common mistakes with React Testing Library](https://kentcdodds.com/blog/common-mistakes-with-react-testing-library)
- [Vitest: Mocking Requests](https://vitest.dev/guide/mocking/requests)
- [Google Testing Blog: Code Coverage Best Practices](https://testing.googleblog.com/2020/08/code-coverage-best-practices.html)
