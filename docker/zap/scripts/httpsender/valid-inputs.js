// ZAP httpsender script（ADR-056）。
// ZAP は OpenAPI の契約から作る要求のパスとクエリに変数名を入れ、ID の型の変換で 400 になる。
// 一覧の API の応答から実在の ID を global var に保存し、変数名と完全に一致する値だけを置き換える。
// 攻撃の入力は変数名と一致しないので、置き換えずに送る。
// 更新系の要求は Idempotency-Key が必須で、同じキーの再送は本文が違うと 400 になる（ADR-126）。
// そのため、キーが無いか形式の正しいキーのときは、要求ごとに新しいキーを付ける。
// テナントを選んだ後の /api/ への更新系の要求は、SPA と同じく、画面が見ているテナントの ID を X-Expected-Tenant-Id で申告する必要がある（ADR-153）。
// GET /api/v1/current-tenant の応答からテナントの ID を保存し、header が無い更新系の要求に付ける。
var ScriptVars = Java.type("org.zaproxy.zap.extension.script.ScriptVars");
var UUID = Java.type("java.util.UUID");
var TARGET_HOST = "localhost";
var TARGET_PORT = 4173;
var SAFE_METHODS = ["GET", "HEAD", "TRACE", "OPTIONS"];
var QUOTED_UUID = /^"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"$/;
var CURRENT_TENANT = "/api/v1/current-tenant";
var EXPECTED_TENANT_HEADER = "X-Expected-Tenant-Id";
// 変数名ごとの、実在の ID を取る一覧の API と、一覧の行から ID を選ぶ方法。
// userId は MEMBER だけを選び、test-admin と唯一の ADMIN を所属の削除と変更の対象にしない。
// ponytail: 保存する ID は変数名ごとに 1 件で、更新系の要求がその対象を消すと、一覧を再取得するまで消えた ID を送る（404 や 422 になる）。
var ID_SOURCES = {
  userId: {
    list: "/api/v1/current-tenant/members",
    pick: function (item) { return item.role === "MEMBER" ? item.userId : null; },
  },
};

function isTarget(uri) {
  return String(uri.getHost()) === TARGET_HOST && uri.getPort() === TARGET_PORT;
}

function realId(value) {
  return (ID_SOURCES.hasOwnProperty(value) && ScriptVars.getGlobalVar("id-" + value)) || value;
}

function sendingRequest(msg, initiator, helper) {
  var header = msg.getRequestHeader();
  var uri = header.getURI();
  var path = String(uri.getEscapedPath());
  if (!isTarget(uri) || path.indexOf("/api/") !== 0) return;
  var unsafe = SAFE_METHODS.indexOf(String(header.getMethod())) < 0;
  var tenant = ScriptVars.getGlobalVar("expected-tenant");
  if (unsafe && tenant && header.getHeader(EXPECTED_TENANT_HEADER) === null) {
    header.setHeader(EXPECTED_TENANT_HEADER, tenant);
  }
  if (path.indexOf("/api/v1/") !== 0) return;
  var realPath = path.split("/").map(realId).join("/");
  if (realPath !== path) uri.setEscapedPath(realPath);
  var query = uri.getEscapedQuery();
  if (query !== null) {
    var realQuery = String(query).split("&").map(function (pair) {
      var eq = pair.indexOf("=");
      return eq < 0 ? pair : pair.slice(0, eq + 1) + realId(pair.slice(eq + 1));
    }).join("&");
    if (realQuery !== String(query)) uri.setEscapedQuery(realQuery);
  }
  if (!unsafe) return;
  var key = header.getHeader("Idempotency-Key");
  if (key === null || QUOTED_UUID.test(String(key))) {
    header.setHeader("Idempotency-Key", '"' + UUID.randomUUID().toString() + '"');
  }
}

function responseReceived(msg, initiator, helper) {
  var header = msg.getRequestHeader();
  if (String(header.getMethod()) !== "GET" || !isTarget(header.getURI())) return;
  if (msg.getResponseHeader().getStatusCode() !== 200) return;
  var path = String(header.getURI().getEscapedPath());
  if (path === CURRENT_TENANT) {
    var tenantId;
    try {
      tenantId = JSON.parse(String(msg.getResponseBody().toString())).tenantId;
    } catch (e) {
      return;
    }
    if (typeof tenantId === "string") ScriptVars.setGlobalVar("expected-tenant", tenantId);
    return;
  }
  for (var name in ID_SOURCES) {
    if (ID_SOURCES[name].list !== path) continue;
    var items;
    try {
      items = JSON.parse(String(msg.getResponseBody().toString())).items;
    } catch (e) {
      return;
    }
    if (!Array.isArray(items)) return;
    for (var i = 0; i < items.length; i++) {
      var id = items[i] ? ID_SOURCES[name].pick(items[i]) : null;
      if (typeof id === "string") {
        ScriptVars.setGlobalVar("id-" + name, id);
        return;
      }
    }
  }
}
