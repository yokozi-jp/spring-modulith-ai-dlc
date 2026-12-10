---
type: Runbook
title: API エラーのログイベント
description: API の例外処理（ApiExceptionHandler と SecurityConfig）が出す WARN と ERROR のログイベントと、401 と 403 の INFO のログイベントについて、発生原因と運用者の対応を定める運用定義。そのログに対応するとき、そのログを追加または変更するときに使う。
tags: [runbook, observability, logging, operations, web-api]
---

# API エラーのログイベント

API の例外処理は、5xx を `ERROR`、入力検証の 400 を `WARN`、その他の 4xx を `INFO` で記録する。
`INFO` の 4xx のうち 401 と 403 は、ほかの 4xx と別の event 名で記録する。
security の entry point と access denied handler は、例外を例外処理が扱わなかったときに `WARN` で記録する。
この文書は `WARN` 以上の event と 401 と 403 の event の運用定義で、項目は[運用者が対応するログイベントの管理](log-operational-events.md)に従う。
`INFO` の event は運用定義を要求しないが、401 と 403 の event は認証と認可の失敗を数えたり、不正なアクセスを見つける規則を作ったりできるよう、別の event 名にして書く。
この 2 つの event は `INFO` なので通知されず、運用者が調査のために読む。
ほかの 4xx の `API client error`（`INFO`）は運用定義を要求しないため書かない。

## Unhandled API exception

- **event 名**：`Unhandled API exception`
- **レベル**：`ERROR`
- **事象**：API の request の処理で 5xx を返した。
- **属性**：`http.response.status_code`、`exception.type`、`exception.message`、`exception.stacktrace`
- **利用者への表示**：`type` は `about:blank`、message key は `problem.title.<status>`
- **発生原因**：実装の不備（未処理の例外、応答の変換の失敗、戻り値の制約違反）と、回復しない通信や依存先のエラー。
- **対応**：`exception.type` と trace で発生箇所を特定し、当日中に復旧する。実装の不備なら修正する。

## API validation failed

- **event 名**：`API validation failed`
- **レベル**：`WARN`
- **事象**：API の入力検証で 400 を返した。
- **属性**：`http.response.status_code`
- **利用者への表示**：`type` は `/problems/validation-error`、message key は `problem.title.validation-error`
- **発生原因**：SPA の入力検証の漏れか、SPA と API の制約の不一致。
- **対応**：trace から request の path を特定し、数営業日以内に該当画面の検証を API の制約に合わせる。

## API authentication required

- **event 名**：`API authentication required`
- **レベル**：`INFO`
- **事象**：認証されていない（セッションがないか期限が切れた）API の request に 401 を返した。
- **属性**：`http.response.status_code`、`problem.type`、MDC の `user.id`、`tenant.id`（束縛していれば）
- **利用者への表示**：`type` は `about:blank`、message key は `problem.title.401`
- **発生原因**：セッションの期限切れ、ログインしていない利用者の操作、SPA のログインへの遷移の不具合、セッションを持たないクライアントによる API の探索。
- **対応**：SPA は 401 でログインへ遷移するため、セッションの期限切れによる 401 は散発的に出るだけで、対応は要らない。
  401 のログはセッションがないので `user.id` を持たない。
  同じ path への 401 が短い間隔で続くときは、trace の受信の span の `url.path` で path を特定し、SPA のログインへの遷移の不具合か、SPA を通らない呼び出し（API の探索）かを調べる。

## API access denied

- **event 名**：`API access denied`
- **レベル**：`INFO`
- **事象**：API の request（`/logout` を含む）を拒否し、403 を返した。
- **属性**：`http.response.status_code`、`problem.type`、MDC の `user.id`、`tenant.id`（束縛していれば）
- **利用者への表示**：認可の拒否は `type` が `about:blank` で message key が `problem.title.403`、それ以外は `type` が原因ごとの `/problems/<kebab-case>` で message key が `problem.title.<kebab-case>`
- **発生原因**：認可の規則（`hasRole("ADMIN")` など）の拒否、テナントの選択と照合（`TenantSelectionFilter`）の拒否、別のオリジンからの更新の拒否（`CrossOriginRequestFilter`）、CSRF のトークンの照合の失敗。
  どの経路でも同じ event 名になり、`problem.type` で経路を見分ける（[ADR-136](../adr/ADR-136-reject-cross-origin-updates-by-origin-and-fetch-metadata.md)）。
- **対応**：`problem.type` ごとに次を調べる。
  利用者は `user.id`（認証済みのとき）、path は trace の受信の span の `url.path` で特定する。
  - `about:blank`：認可の規則が拒否した。
    同じ `user.id` が権限のない path を続けて呼ぶときは、SPA が権限のない操作を見せていないかと、権限の探索でないかを調べる。
  - `/problems/tenant-not-selected`：テナントを選ぶ前に、テナントの決まっている必要がある API を呼んだ。
    所属が消えてテナントの選択が外れた利用者でも出る。
    多くの利用者で続くときは、SPA がテナントを選ぶ前に業務の API を呼んでいないかを調べる。
  - `/problems/tenant-mismatch`：要求の `X-Expected-Tenant-Id` が、選んでいるテナントと違うか、更新系の要求で付いていない、空、UUID でない、2 行以上のどれかである（[ADR-153](../adr/ADR-153-allow-tenant-reselection-and-verify-expected-tenant-header.md)）。
    別のタブでテナントを選び直した後の古い画面の操作でも出る。
    header のない更新系の要求が続くときは、SPA の不具合か、SPA を通らない呼び出しかを調べる。
  - `/problems/csrf-token-invalid`：CSRF のトークンがないか一致しない。
    多くの利用者で続くときは、SPA がトークンを送っているかと、CSRF の Cookie の設定を調べる。
    少数の利用者に偏るときは、SPA を通らない呼び出しを疑う。
  - `/problems/cross-origin-request-rejected`：`Origin` か `Sec-Fetch-Site` が別のオリジンを示す更新系の要求を、CSRF のトークンを確かめる前に拒否した。
    多くの利用者で続くときは、公開するホスト名と、proxy が `Origin` を書き換えていないかを調べる。
    少数の利用者に偏るときは、別のサイトからの CSRF の試みか、ブラウザの拡張機能を疑う。

## Unresolved API security exception

- **event 名**：`Unresolved API security exception`
- **レベル**：`WARN`
- **事象**：API の未認証または認可の拒否を例外処理が扱わず、401 または 403 で sendError した。
- **属性**：`http.response.status_code`、`exception.type`、`exception.message`、`exception.stacktrace`
- **利用者への表示**：`/error` が返す 401 または 403 の Problem Details で、`type` は `about:blank`、message key は `problem.title.<status>`
- **発生原因**：実装の不備で、例外処理の advice が security の例外を扱っていない。
- **対応**：`exception.type` と trace から例外の型を特定し、数営業日以内に advice が扱うよう修正する。

## Unresolved API security exception after commit

- **event 名**：`Unresolved API security exception after commit`
- **レベル**：`WARN`
- **事象**：API の未認証または認可の拒否を例外処理が扱わず、応答が commit 済みのため sendError しなかった。
- **属性**：`http.response.status_code`、`exception.type`、`exception.message`、`exception.stacktrace`
- **発生原因**：実装の不備で、例外処理の advice が応答の本文を書いた後に失敗した。
- **対応**：`exception.type` と trace から advice の失敗箇所を特定し、利用者が受け取った不完全な応答の request を確かめ、数営業日以内に修正する。
