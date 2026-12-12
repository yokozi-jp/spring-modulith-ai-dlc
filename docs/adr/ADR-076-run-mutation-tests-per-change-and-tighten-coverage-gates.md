---
type: ADR
title: 'ADR-076: PIT を必須でない別のワークフローで変更ごとに実行し、coverage の下限に line とクラスやファイルごとの下限を加える'
description: PIT を手動実行だけから、差分のクラスに絞った PR ごとと週 1 回の全体の実行に改め、ADR-012 と ADR-027 の coverage の下限を全体の line とクラスやファイルごとの branch と line へ広げる決定。
tags: [adr, testing, quality, ci]
---

# ADR-076: PIT を必須でない別のワークフローで変更ごとに実行し、coverage の下限に line とクラスやファイルごとの下限を加える

## Status

Proposed

## Date

2026-10-11

## Context

[ADR-012](ADR-012-adopt-property-based-and-mutation-testing.md) は、業務ロジックがない段階の判断として、PIT を Backend CI の手動実行だけに置いた。
その後、product、ordering、payment の参照業務機能が入り、変異させる業務コードとテストができた。
手動実行だけでは誰も実行せず、テストの検出力が下がっても気づけない。
一方、PIT は全体の実行に通常のテストの数倍の時間がかかり、スコアの基準値もまだない。

coverage の下限は、バックエンドが JaCoCo の全体の branch 85%、フロントエンドが [ADR-027](ADR-027-adopt-frontend-testing-stack.md) の全体の branch 85% だけである。
全体の比率だけでは、ほかのクラスの余裕に隠れて、テストのないクラスやファイルが加わっても失敗しない。
実際、main の CI の JaCoCo の結果では、`OrderLine` の分岐が 0%、payment の `Money` の分岐が 50% のまま全体は 89.6% で通っていた。

最初の案は、差分のクラスがないときに全体を変異させた。
テストと `build.gradle` だけを変えた PR では差分のクラスが 0 件で全体を変異させ、minion の TIMED_OUT を 13 回繰り返して 60 分の timeout で止まった。

2026-10-11 の実測は次のとおりである。

| 対象                 | 全体の branch | 全体の line | 最小の branch                           | 最小の line                         |
| -------------------- | ------------- | ----------- | --------------------------------------- | ----------------------------------- |
| バックエンド（main） | 89.6%         | 98.4%       | 66.7%（`JooqObservationConfig` の内部） | 71.4%（`GatewayPaymentCode`）       |
| フロントエンド       | 89.55%        | 97%         | 61.76%（`use-order-status-actions.ts`） | 66.66%（`orders/new.tsx` の route） |

バックエンドの最小の値は、`OrderLine` と payment の `Money` のテストを足した後の値である。
同じ日に、エラー応答を直す 2 つの PR が業務コードとテストを加えている。

最初の Decision では、フロントエンドのファイルごとの下限を `task fe-coverage` の Node のスクリプトが `coverage-summary.json` から検査した。
Vite+ 0.3.3 の Vitest 4.1 の `perFile` は全体の下限をそのままファイルごとに当てるだけで、ファイルごとに別の値を持てなかったためである。
Vite+ 1.6.0 の Vitest 5.1.0 は `perFile` に `{ branches: 60, lines: 65 }` の形で値を渡せるので（Vite+ を 1.x に上げるかの調査で確かめ、1.6.0 に上げた）、検査を `vite.config.ts` へ移すように Decision を書き直した。

最初の Decision では「main の実行は取り消さない」と書いた。
実際は、同じ group が持てる待ちの実行は 1 つなので、後の push が待ちの main の実行を置き換える。
2026-10-11 から 2026-11-18 09:15 UTC までの main の push の 36 件のうち 7 件が、job が 1 つも始まらないまま取り消された。
この頻度を受け入れ、Decision に待ちの実行の置き換えを書き足した（頻度を変えないことは、mutation test の運用を比べた調査で決めた）。

その後、2026-11 の GitHub Actions の実行時間が 58,168 分になった。
2026-11-26 から 2026-12-01 に、main への push の 26 件で全体の実行が起動し、job が動いたのは 10 件だった。残りは待ちの実行の置き換えで、job が 0 件だった。
動いた 10 件の job の時間は合計約 1,385 分（1 回約 140 分、成功した回は 134 分から 166 分）で、同じ期間の全 workflow の合計（約 4,060 分、壁時計の時間）の約 3 分の 1 にあたる。
1 回は 180 分の timeout で取り消され、1 回はテストの失敗で 57 分で止まった。
全体の実行は main の push ごとに基準値を作る必要がなく、PR は差分のクラスを別に検査するため、main の push ごとの実行を週 1 回の schedule に改めた。

## Decision

PIT を Backend CI から外し、必須チェックにしない `mutation-test.yml` のワークフローで実行する。
起動の条件は Backend CI のパスから PIT に関係しないものを除いた一覧の変更を含む PR、毎週日曜 03:23 UTC の schedule、手動実行とする。
PR では、`origin/<base>` からの差分にある `src/main/java` のクラスとその内部クラスだけを変異させる。
差分のテスト `FooTest` があれば、同じパッケージの `Foo` も変異させる。
テストは、変異させるクラスのパッケージ以下のものだけを使う。
変異させるクラスがないときは PIT を実行せず、差分を取れないときは失敗する。
schedule と手動実行では、全体を全テストで変異させる。
差分の求め方は `task be-mutation-test` の `PIT_CHANGED_SINCE` に置き、CI はこの Task を呼ぶ。

PIT の minion は 1 つにし、timeout を既定の 1.25 倍と 4 秒から 2 倍と 30 秒に広げる。
テストが共有のテスト DB の表を消すため、minion を並列にできない。
また、新しい minion は Spring のコンテキストを作り直すため、既定の timeout ではその起動を TIMED_OUT とみなしやすい。
ジョブの timeout は PR で 60 分、全体の実行で 240 分とする。
PR の実行は後の push で取り消し、全体の実行は取り消さない。
schedule と main での手動実行は同じ group に入るので、全体の実行中に手動実行が 2 回重なると、待ちの 1 件が置き換えられる。
全体の実行のレポートの artifact は 90 日、PR のレポートは 14 日残す。

PIT にはスコアの閾値を置かない。
ジョブは、テストの失敗などで PIT が完走しないときだけ失敗し、結果は HTML と XML のレポートを artifact で確かめる。
スコアの閾値は、schedule の実行で基準値がたまってから別の ADR で決める。

coverage の下限を次の値にする。
全体の値は実測の少し下に、クラスやファイルごとの値は実測の最小の少し下に置く。

| 対象                                        | branch | line |
| ------------------------------------------- | ------ | ---- |
| バックエンドの全体（JaCoCo の bundle）      | 88%    | 95%  |
| バックエンドのクラスごと（JaCoCo の CLASS） | 65%    | 70%  |
| フロントエンドの全体                        | 88%    | 95%  |
| フロントエンドのファイルごと                | 60%    | 65%  |

計測する分岐や行がないクラスとファイルは、クラスやファイルごとの下限で落とさない（Vitest は 100% と数える）。
対象から外すのは、これまでどおり生成コードと起動の処理だけとし、低いクラスやファイルを個別に外さない。
下限を割ったときは、ローカルと CI の `be-test` と `fe-coverage` が失敗する。

フロントエンドの全体の下限は各 package の `vite.config.ts` の `thresholds` で、ファイルごとの下限は同じ `thresholds` の `perFile` で検査する。

## Consequences

### Positive

- 業務コードを変える PR ごとに、変えたクラスのテストの検出力をレポートで確かめられる。
- 差分のクラスとそのパッケージのテストに絞るため、PR での PIT の所要時間は変えたクラスの数と、そのパッケージのテストの重さで決まる。
  ドメインのクラスだけを変える PR は、Spring を起動しない単体テストだけで変異を確かめる。
- テストのないクラスやファイルを加えると、全体の余裕があっても失敗する。
- 全体の line の下限により、分岐のないコードのテストの抜けも検出する。

### Negative

- PR ごとに PIT が走り、Actions の実行時間が増える。
- 差分のクラスだけを変異させるため、変えていないクラスの検出力の低下は次の週次の全体の実行まで分からず、原因の commit は最大 1 週間分の範囲までしか絞れない。
- 基準値になる全体の実行が、週に約 10 回から 1 回に減る。スコアの閾値を決める ADR は、その分だけ遅れる。
- schedule の失敗は、cron を最後に変えた人にしか通知されない。週次の実行の結果は、Actions の一覧で確かめる。公開リポジトリの schedule は、60 日間活動がないと無効になる。
- PR ではほかのパッケージのテストを使わないため、別のパッケージの結合テストだけが殺す変異は PR のレポートで生き残る。
  正しい値は週次の全体の実行で確かめる。
- `com.example.demo` の直下のクラス（`DemoApplication`）を変えると全テストを使い、PR の実行が全体の実行に近づく。`platform` のクラスは同じパッケージのテストだけを使うので、ベースパッケージの直下にある契約のテストだけが殺す変異は PR のレポートで生き残る（[ADR-145](ADR-145-split-packages-by-role-and-add-platform-module.md)）。
- minion が 1 つのため、全体の実行は変異の数に比例して長い。
- 下限の余裕が小さく、低いクラスやファイルを触る変更で、テストを足す作業が生じることがある。

### Neutral

- PIT のジョブは必須チェックでないため、失敗しても merge を止めない。
  PR の失敗はレビューで、全体の実行の失敗は Actions の一覧で確かめる。
- 下限は実測に合わせた値であり、テストが増えたら上げる。

## Alternatives Considered

### Alternative 1: PIT を Backend CI のジョブとして毎回実行する

- Description：Backend CI に PIT のジョブを置き、PR と push で実行する。
- Pros：ワークフローが 1 つで済む。
- Cons：Backend CI の必須チェックと同じ実行に入り、PIT の遅さと失敗が必須の結果の確認を遅らせる。

### Alternative 2: PIT のスコアに閾値を置いて必須チェックにする

- Description：スコアが閾値を下回る PR を拒否する。
- Pros：テストの検出力の低下を自動で止められる。
- Cons：基準値がなく、閾値を根拠のある値にできない。

### Alternative 3: PR でも全体を変異させる

- Description：差分を求めず、毎回すべてのクラスを変異させる。
- Pros：変えていないクラスの検出力の低下も PR で分かる。
- Cons：業務コードが増えるほど所要時間が伸び、変えたクラスの結果を探しにくい。

### Alternative 4: 全体の branch の下限だけを上げる

- Description：下限の種類を増やさず、全体の branch を 88% に上げる。
- Pros：設定の変更が 1 か所で済む。
- Cons：テストのないクラスやファイルが全体の余裕に隠れる問題が残る。

### Alternative 5: 全体の実行を main への push ごとに続ける

- Description：main へ push するたびに全体を変異させる。
- Pros：基準値が commit ごとにたまり、低下を起こした commit を絞れる。
- Cons：1 回約 140 分で、2026-11-26 から 12-01 の実行時間の約 3 分の 1 を占めた。待ちの実行の置き換えで、約 4 割の実行は job が動かず、基準値としても欠ける。

### Alternative 6: 全体の実行を毎晩の schedule にする

- Description：毎晩 1 回、全体を変異させる。
- Pros：低下を起こした commit を 1 日分の範囲まで絞れる。
- Cons：週 1 回の 7 倍の時間がかかる。閾値を決めていない今は、基準値を週 1 回ためれば足りる。閾値を置く段階で見直す。

## References

- [ADR-012: プロパティベーステストとミューテーションテストを採用する](ADR-012-adopt-property-based-and-mutation-testing.md)
- [ADR-027: Frontend のテスト基盤を標準化する](ADR-027-adopt-frontend-testing-stack.md)
- [ADR-063: Gradle の依存キャッシュを MIT の範囲で restore-keys 付きに復元する](ADR-063-restore-gradle-cache-with-restore-keys-on-mit-caching.md)
- [JaCoCo: Check](https://www.jacoco.org/jacoco/trunk/doc/check-mojo.html)
- [Vitest: coverage.thresholds](https://vitest.dev/config/coverage)
- `.github/workflows/mutation-test.yml`
- `backend/build.gradle`
- `frontend/apps/web/vite.config.ts`
- `frontend/packages/api/vite.config.ts`
- `frontend/packages/ui/vite.config.ts`
- `frontend/lint/workspace-layout.test.js`
- `Taskfile.yml`
