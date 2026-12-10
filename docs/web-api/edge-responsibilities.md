---
type: Convention
title: 入口とAPIの機能配置
description: APIの前段にある入口（リバースプロキシ、CDN、WAF）とアプリケーションの役割分担、レート制限、リクエストサイズ、圧縮、タイムアウトの置き場所を定める規約。入口の構成を決めるとき、レート制限やタイムアウトを設定するとき、時間のかかるAPIを設計するときに読む。
tags: [convention, web-api, infrastructure, future-arch-guidelines]
---

# 入口とAPIの機能配置

レート制限、リクエストサイズの上限、低速な送信による攻撃への対策、応答の圧縮は、APIの前段にある入口に置く。
入口にはルーティングと横断的な制御だけを持たせ、業務ロジックやリクエストとレスポンスの変換を持たせない。
処理の打ち切りは呼び出し元のキャンセルを基本とし、非同期タスクには最長実行時間を決める。

## 入口の範囲

**入口**：ブラウザとバックエンドのあいだに置き、パスでSPAとAPIへ振り分けるリバースプロキシ、CDN、WAFの総称。
入口の構成とパスの振り分けは[ADR-014](../adr/ADR-014-use-same-origin-spa-security-boundary.md)に従う。

## 入口に持たせる機能

- **レート制限**：大量の呼び出しを遮断し、超過したら`429 Too Many Requests`と`Retry-After`ヘッダーを返す。
- **リクエストサイズの上限**：巨大なヘッダーと本文を拒否する。
  アプリケーションへ届いた本文の超過は413を返す。
  入口の設定が抜けても守れるよう、アプリケーションも`/api/**`のPOST、PUT、PATCH、DELETEで`Content-Length`を上限（`app.http.max-request-body-size`、既定64KB）と比べ、認証より前に拒否する。
  本文を持つのに`Content-Length`がない要求（chunked）は、大きさを読む前に知れないので411にする。
  ヘッダーの超過は[アプリより前に拒否される要求](#アプリより前に拒否される要求)になる。
- **低速な送信への対策**：本文を少しずつ送り続けて接続を占有する攻撃（Slow DoS）を遮断する。
- **応答の圧縮**：JSONの応答をgzipで圧縮する。
- **攻撃文字列の検知**：SQLインジェクションやXSSの文字列を検知する。

攻撃文字列の検知は第二防御であり、アプリケーションでもSQLのパラメータをバインドし、HTMLへの出力をエスケープする。
認証と認可は入口に持たせず、[ADR-007](../adr/ADR-007-session-based-auth-with-oidc-pkce.md)に従いアプリケーションで行う。
応答のキャッシュは[APIのリクエストヘッダーとレスポンスヘッダー](headers.md)の`Cache-Control`に従う。

## アプリより前に拒否される要求

入口を通っても、Tomcatは、リクエスト行とヘッダーの合計が`server.max-http-request-header-size`（既定8KB）を超えると、アプリへ渡さず`text/html`の400を返す。
HTTPバージョンが不正な要求には、同じく`text/html`の505を返す。
どちらもProblem Detailsにならず、Spring Bootの設定でProblem Detailsにする方法は見つかっていない。
RFC 9112 3は、実装が解釈しない長さのrequest-targetに414を求める（MUST）が、Tomcatは414を返さない。
同じ節は、実装が少なくとも8000オクテットのリクエスト行を受け付けることを推奨する（RECOMMENDED）が、これは最小の長さであり、上限ではない。
入口の上限（ALBなど）は、Tomcatより先に効くことがあり、確かめていない。
8KBを超えるURLを作るエンドポイントは、POSTで検索する（[検索にPOSTを使う条件](http-methods.md#検索にpostを使う条件)）。

## 入口のアクセスログ

アプリケーションは HTTP アクセスログを出さない（[ADR-134](../adr/ADR-134-read-http-requests-from-traces-and-metrics-without-access-log.md)）。
標本化に左右されず全要求を残す必要がある運用（監査、攻撃の追跡）は、入口のアクセスログで満たす。

- 入口のアクセスログは、全要求を対象にし、標本化しない。
- 入口のログは URL の query string を含むことがある。秘密情報と個人情報を query string に載せない（[クエリパラメータ](query-parameters.md)）。
- 入口のログはアプリケーションの Collector を通らず、allowlist も表示時のマスクも効かない。閲覧権限は運用担当者と障害対応者に限る。
- 入口のログの保存先、保持期間、閲覧の監査は未定である。入口を構成するときに決め、この節に書く。

## 入口に持たせない機能

入口には、リクエストとレスポンスの変換、複数APIの集約、業務ロジックを持たせない。
機能の実装先が複数あると、テストでの品質保証と変更時の影響調査が難しくなるためである。

## 利用者単位のレート制限

利用者やAPIアクセスキーの単位でレート制限が必要になり、入口で実現できない場合だけ、アプリケーションで実装する。
その場合は、DBではなくキャッシュサーバーで回数を数え、制限を超えたら入口と同じく429と`Retry-After`を返す。

## タイムアウト

- 入口のタイムアウトは、アプリケーションの処理時間の上限より短くしない。
- 画面から呼ばれるAPIの処理を打ち切るかは、利用者への応答の要件に合わせて呼び出し元が判断し、キャンセルする。
- 非同期APIで作成したタスクはキャンセルする利用者がいないため、あらかじめ決めた最長実行時間で打ち切る。
- 応答時間の要件を超えたリクエストは、トレースIDで後から調査できるようにする。

アプリケーションから外部への呼び出しのタイムアウトは[ADR-019](../adr/ADR-019-define-resilience-and-capacity-guardrails.md)に従う。

## 出典

- フューチャー株式会社「Web API設計ガイドライン」（[アーキテクチャ設計ガイドライン](https://future-architect.github.io/arch-guidelines/documents/forWebAPI/web_api_guidelines.html)、commit `e309a6d`）、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)
- このリポジトリの規約に合わせて抜粋、再構成、改変している。取り込みの方針は [ADR-040](../adr/ADR-040-import-future-architecture-guidelines.md) に従う。
