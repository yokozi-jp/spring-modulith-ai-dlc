---
type: Runbook
title: /collect が広告ブロッカーに遮断されるかを確かめる
description: ブラウザの受け口 `/collect` への送信が、EasyList、EasyPrivacy、uBlock Origin の既定の filter list に遮断されるかを filter engine で確かめる手順と、2026-12-02 に確かめた結果。受け口のパスや Faro の送信先を変えるとき、本番のホスト名を決めるとき、ブラウザのテレメトリが届かない原因に広告ブロッカーを疑うときに読む。
tags: [runbook, observability, frontend, faro]
---

# /collect が広告ブロッカーに遮断されるかを確かめる

- `/collect` は、2026-12-02 の EasyList、EasyPrivacy、uBlock Origin の既定の filter list に遮断されない。パスは変えない。
- 遮断される例外は、アプリを配信する host が `analytics.` か `track.` で始まるときである。
- 遮断されても、アプリは止まらず、ブラウザのテレメトリが届かないだけである（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。

Faro は `/collect` へ、同一オリジンで Cookie を付けず、query なしの POST を送る（`frontend/apps/web/src/lib/telemetry.ts`）。 `/collect` は Google Analytics の送信先と同じ名前なので、一般的な規則に当たる可能性があった。

## 確かめ方

filter engine の `@ghostery/adblocker`（uBlock Origin の記法を解釈する）に、次の list を読ませる。 uBlock Origin 本体とブラウザ拡張では確かめていない。

- EasyList
- EasyPrivacy
- uBlock filters、Privacy、Unbreak、Badware risks、Quick fixes（uBlock Origin の既定で有効な list）

Peter Lowe's の list は host の一覧で、path を見ないので対象にしない。

要求は、同一オリジンの `/collect` を、型 `xhr`、`fetch`、`ping` で照合する。 遮断される要求の対照（Google Analytics の `/collect` など）を同じ engine に当て、engine が規則を適用していることも確かめる。 同一オリジンの `/collect?tid=1` が遮断されることも対照にしている。 対照が遮断されないか、`/collect` が遮断されると、スクリプトは終了コード 1 で終わる。

```bash
mkdir /tmp/adblock-check && cd /tmp/adblock-check
npm init -y
npm install @ghostery/adblocker@2.20.3
# 次の check.mjs を置く
node check.mjs
```

```js
import { FiltersEngine, Request } from "@ghostery/adblocker";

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

const texts = [];
for (const [name, url] of Object.entries(lists)) {
  const text = await (await fetch(url)).text();
  const stamp = text.match(/^! (?:Version|Last modified): .*$/m)?.[0];
  console.log(`${name}: ${stamp}`);
  texts.push(text);
}
const engine = FiltersEngine.parse(texts.join("\n"), {
  loadCosmeticFilters: false,
});

const blocked = (url, type) => {
  const origin = new URL(url).origin;
  return engine.match(
    Request.fromRawDetails({ url, sourceUrl: `${origin}/orders`, type }),
  ).match;
};
const types = ["xhr", "fetch", "ping"];
const rows = [
  ...[
    "https://www.google-analytics.com/collect",
    "https://www.google-analytics.com/g/collect",
  ].map((u) => ["control", u, "xhr", true]),
  ...[
    "https://app.example.com/collect?tid=1",
    "https://app.example.com/api/collect",
  ].map((u) => ["control", u, "xhr", true]),
  ...[
    "https://app.example.com/collect",
    "http://localhost:5173/collect",
  ].flatMap((u) => types.map((t) => ["subject", u, t, false])),
  ...[
    "https://analytics.example.com/collect",
    "https://track.example.com/collect",
  ].map((u) => ["caveat", u, "xhr", undefined]),
];
let failed = false;
for (const [kind, url, type, expected] of rows) {
  const actual = blocked(url, type);
  const unexpected = expected !== undefined && actual !== expected;
  failed ||= unexpected;
  console.log(
    `${unexpected ? "NG" : "ok"}  ${kind.padEnd(7)} ${actual ? "blocked" : "allowed"}  ${type.padEnd(5)} ${url}`,
  );
}
process.exit(failed ? 1 : 0);
```

list は更新されるので、実行した日付と list の版を結果に添える。

## 結果（2026-12-02）

確かめた list の版は次のとおり。

- EasyList：Version 202612021145
- EasyPrivacy：Version 202612021145
- uBlock filters：Last modified 02 Dec 2026 09:54:38
- uBlock filters – Privacy：Last modified 01 Dec 2026 09:34:58
- uBlock filters – Unbreak：Last modified 29 Nov 2026 14:20:31
- uBlock filters – Badware risks：Last modified 02 Dec 2026 10:03:45
- uBlock filters – Quick fixes：Last modified 29 Nov 2026 05:46:03

結果は次のとおり。

- `https://app.example.com/collect` と `http://localhost:5173/collect` は、3 つの型のどれでも遮断されない。
- 対照の `https://www.google-analytics.com/collect` と `/g/collect` は遮断される。
- 対照の `https://app.example.com/collect?tid=1` と `https://app.example.com/api/collect` は遮断される。
- `https://analytics.example.com/collect` と `https://track.example.com/collect` は遮断される。

host を限らない規則のうち、`/collect` だけの path に当たるのは、EasyPrivacy の `://analytics.*/collect` と `://track.*/collect` の 2 つだった。 ほかの規則は、`/collect?tid=` のように query や下の path を要求するか、`/api/collect` のように前に path を持つか、特定の domain（`||route.com/collect` など）に限る。 Faro は query を付けないので、query を要求する規則には当たらない。

## 遮断されるときの対応

配信する host が `analytics.` か `track.` で始まるときは、host を変える。 `/collect` を変えるときは、次を同じ変更で直し、変えたあとの名前もこの手順で確かめる。

- `frontend/apps/web/src/lib/telemetry.ts` の送信先
- `frontend/apps/web/vite.config.ts` の proxy
- `frontend/apps/web/e2e/telemetry.ts` の `page.route`
- `Taskfile.yml` の `otel-collector-check` が faro receiver へ送るパス
- 本番の CDN か reverse proxy の転送規則
- docs と ADR-068

faro receiver は `/collect` 以外のパスの POST も受けるので、Collector の設定にパスはない。
