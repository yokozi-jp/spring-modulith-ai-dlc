# 可観測性とログ

- [可観測性データの規約](conventions.md)：ログと例外の記録、相関、ログとトレースのテナントと利用者の項目、発生源で渡さない値、Collector の allowlist、保持、アクセス、本番の受け入れ条件を確認するとき、Collector の設定を変えるとき、フロントエンドのテレメトリに値を足すとき（フロントエンドの allowlist を確認するとき）、本番のロググループを作るとき
- [指標の名前と属性](metrics.md)：バックエンドの指標や span の属性を足す、変えるとき、`management.observations`、`management.metrics`、`management.otlp.metrics` の設定を変えるとき、ダッシュボードや警報のクエリを書くとき
- [可観測性データ混入対応](runbook-data-contamination.md)：アプリケーションから渡さないと決めた値（秘密情報、意図して出した個人データ）を可観測性データから検知し、生成停止、削除、確認、記録を行うとき
- [ブラウザのテレメトリの法務の確認の資料](browser-telemetry-legal-review.md)：本番でブラウザのテレメトリを有効にする前に法務の確認を受けるとき、転用先で有効にするか決めるとき
- [/collect が広告ブロッカーに遮断されるかを確かめる](runbook-adblock-collect.md)：ブラウザの受け口 `/collect` のパスや Faro の送信先を変えるとき、本番のホスト名を決めるとき、ブラウザのテレメトリが届かない原因に広告ブロッカーを疑うとき
- [API エラーのログイベント](runbook-api-errors.md)：API の例外処理と security の entry point が出す WARN と ERROR のログ、401 と 403 の INFO のログに対応するとき、そのログを追加または変更するとき
- [ログレベルの使い分けと切り替え](log-levels.md)：ログを出力するコードでレベルを選ぶとき、環境のログレベルを変えるとき
- [ログメッセージと属性の書き方](log-messages.md)：ログ出力を書くとき、ログに属性を追加するとき、エラーを利用者へ表示するとき
- [処理ごとに記録するログ](log-output-points.md)：起動処理、HTTP の要求の記録の読み方、大量件数を扱う処理を実装するとき、ブラウザの例外の送り方を確かめるとき
- [運用者が対応するログイベントの管理](log-operational-events.md)：WARN 以上のログを追加または変更するとき、ログの通知を設計するとき
- [イベント出版の再投入のログイベント](runbook-event-publication-resubmission.md)：失敗したイベント出版の定期の再投入が出す ERROR と WARN に対応するとき、上限に達した出版を調べて手で再投入するか片付けるとき、自動の再投入を止めるとき
- [ログの出力コストと量の抑制](log-performance-and-cost.md)：Logback の appender を変更するとき、性能問題やログ費用を調べるとき
- [ローカルでトレースを見る](runbook-local-traces.md)：ローカルの Grafana で、API の応答の traceId やバックエンドのログの trace ID からログとトレースを開くとき、ブラウザを使わずに Tempo を検索するとき、ブラウザの例外や API から SQL までの trace をローカルで確かめるとき
