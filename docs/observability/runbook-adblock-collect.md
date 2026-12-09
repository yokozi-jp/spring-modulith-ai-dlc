---
type: Runbook
title: /collect が広告ブロッカーに遮断されるかを確かめる
description: ブラウザの受け口 `/collect` への送信が、EasyList、EasyPrivacy、uBlock Origin の既定の主な filter list に遮断されるかを filter engine で確かめる手順と、確かめた結果、遮断されるときの対応。受け口のパスや Faro の送信先を変えるとき、本番のホスト名を決めるとき、ブラウザのテレメトリが届かない原因に広告ブロッカーを疑うときに読む。
tags: [runbook, observability, frontend, faro]
---

# /collect が広告ブロッカーに遮断されるかを確かめる

- 受け口のパスか配信する host を変えるときに、この手順を実行する。
- 2026-12-02 の結果は、`/collect` は遮断されず、host が `analytics.` か `track.` で始まる origin だけが遮断される。
- 遮断されても、アプリは止まらず、ブラウザのテレメトリが届かないだけである。
  送信の失敗でアプリを止めない（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。

Faro は `/collect` へ、同一オリジンで Cookie を付けず、query なしの POST を送る（`frontend/apps/web/src/lib/telemetry.ts`）。
`/collect` は Google Analytics の送信先と同じ名前なので、一般的な規則に当たる可能性があった。

## 確かめ方

filter engine の `@ghostery/adblocker` に、次の list を読ませ、要求を照合する。

- EasyList
- EasyPrivacy
- uBlock filters、Privacy、Unbreak、Badware risks、Quick fixes（uBlock Origin の既定で有効な list のうち、path の規則を持つもの）

uBlock Origin 本体とブラウザ拡張では確かめていない。
Peter Lowe's と URLhaus の list は host の一覧で、path を見ないので対象にしない。
engine は、`method=post` などの option を持つ規則の一部を解釈できない。
スクリプトは解釈できない規則の件数を出し、host を限らずに `/collect` を含む規則があれば失敗する。

要求は、同一オリジンの `/collect` を、型 `xhr`、`fetch`、`ping` で照合する。
遮断される要求（Google Analytics の `/collect`、`/collect?tid=1`、`/api/collect`、`analytics.` と `track.` の host）を同じ engine に当て、engine が規則を適用していることも確かめる。
遮断されるはずの要求が遮断されないか、`/collect` が遮断されるか、list を読めないと、スクリプトは終了コード 1 で終わる。
`app.example.com` は本番の host の代わりなので、本番の host が決まったら、host を差し替えて実行する。

```bash
mkdir -p /tmp/adblock-check && cd /tmp/adblock-check
npm init -y
npm install @ghostery/adblocker@2.20.3
# 次の check.mjs を置く
node check.mjs
```

```js
import { FiltersEngine, Request, parseFilters } from "@ghostery/adblocker";

const lists = {
  EasyList: "https://easylist.to/easylist/easylist.txt",
  EasyPrivacy: "https://easylist.to/easylist/easyprivacy.txt",
  "uBlock filters":
    "https://ublockorigin.github.io/uAssets/filters/filters.min.txt",
  "uBlock filters – Privacy":
    "https://ublockorigin.github.io/uAssets/filters/privacy.min.txt",
  "uBlock filters – Unbreak":
    "https://ublockorigin.github.io/uAssets/filters/unbreak.min.txt",
  "uBlock filters – Badware risks":
    "https://ublockorigin.github.io/uAssets/filters/badware.min.txt",
  "uBlock filters – Quick fixes":
    "https://ublockorigin.github.io/uAssets/filters/quick-fixes.min.txt",
};

let failed = false;
const fail = (message) => {
  failed = true;
  console.log(`NG  ${message}`);
};

const texts = [];
for (const [name, url] of Object.entries(lists)) {
  const res = await fetch(url);
  const text = await res.text();
  const stamp = text.match(/^! (?:Version|Last modified): .*$/m)?.[0];
  if (!res.ok || !stamp) {
    fail(`${name} を読めませんでした（${res.status}）`);
    continue;
  }
  console.log(`${name}: ${stamp}`);
  texts.push(text);
}
const text = texts.join("\n");
const config = { loadCosmeticFilters: false, enableOptimizations: false };
const engine = FiltersEngine.parse(text, config);

const { notSupportedFilters } = parseFilters(text, { ...config, debug: true });
console.log(`engine が解釈できない規則: ${notSupportedFilters.length} 件`);
for (const { filter } of notSupportedFilters) {
  if (filter.includes("/collect") && !filter.startsWith("||"))
    fail(`host を限らない未対応の規則を目で確かめる: ${filter}`);
}

const match = (url, type) => {
  const sourceUrl = `${new URL(url).origin}/members`;
  return engine.match(Request.fromRawDetails({ url, sourceUrl, type }));
};
const types = ["xhr", "fetch", "ping"];
const rows = [
  ...[
    "https://www.google-analytics.com/collect",
    "https://www.google-analytics.com/g/collect",
    "https://app.example.com/collect?tid=1",
    "https://app.example.com/api/collect",
    "https://analytics.example.com/collect",
    "https://track.example.com/collect",
  ].flatMap((url) => types.map((type) => [url, type, true])),
  ...[
    "https://app.example.com/collect",
    "http://localhost:5173/collect",
  ].flatMap((url) => types.map((type) => [url, type, false])),
];
for (const [url, type, expected] of rows) {
  const { match: blocked, filter } = match(url, type);
  const label = blocked ? `blocked  <- ${filter}` : "allowed";
  console.log(
    `${blocked === expected ? "ok" : "NG"}  ${type.padEnd(5)} ${url}  ${label}`,
  );
  failed ||= blocked !== expected;
}
process.exit(failed ? 1 : 0);
```

## 結果

確かめた日は 2026-12-02 である。
list は更新されるので、再び確かめるときは、日付と list の版を書き換える。

確かめた list の版は次のとおり。

- EasyList：Version 202612021203
- EasyPrivacy：Version 202612021209
- uBlock filters：Last modified 02 Dec 2026 09:54:38
- uBlock filters – Privacy：Last modified 01 Dec 2026 09:34:58
- uBlock filters – Unbreak：Last modified 29 Nov 2026 14:20:31
- uBlock filters – Badware risks：Last modified 02 Dec 2026 10:03:45
- uBlock filters – Quick fixes：Last modified 29 Nov 2026 05:46:03

結果は次のとおり。
engine が解釈できない規則は 3879 件あり、host を限らずに `/collect` を含むものはなかった。

- `https://app.example.com/collect` と `http://localhost:5173/collect` は、3 つの型のどれでも遮断されない。
- 対照の `https://www.google-analytics.com/collect` と `/g/collect` は遮断される。
- 対照の `https://app.example.com/collect?tid=1` と `https://app.example.com/api/collect` は遮断される。
- `https://analytics.example.com/collect` と `https://track.example.com/collect` は遮断される。
  遮断した規則は EasyPrivacy の `://analytics.*/collect` と `://track.*/collect` である。

host を限らない規則のうち、`/collect` だけの path に当たるのは、この 2 つだった。
ほかの規則は、`/collect?tid=` のように query や下の path を要求するか、`/api/collect` のように前に path を持つか、特定の domain（`||route.com/collect` など）に限る。
Faro は query を付けないので、query を要求する規則には当たらない。

## 遮断されるときの対応

配信する host が `analytics.` か `track.` で始まるときは、host を変える。
`/collect` を変えるときは、次を同じ変更で直し、変えたあとの名前もこの手順で確かめる。

- `frontend/apps/web/src/lib/telemetry.ts` の送信先
- `frontend/apps/web/vite.config.ts` の proxy
- `frontend/apps/web/e2e/support/telemetry.ts` の `page.route`
- `taskfile/observability.yml` の `otel-collector-check` が faro receiver へ送るパス
- 本番の CDN か reverse proxy の転送規則
- docs と ADR-068

faro receiver は `/collect` 以外のパスの POST も受けるので、Collector の設定にパスはない。
