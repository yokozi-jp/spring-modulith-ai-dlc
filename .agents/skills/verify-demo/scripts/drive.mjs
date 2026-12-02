#!/usr/bin/env node
// 検証スタックに Chromium でログインし、journey を 1 つ実行して証拠を build/verify/runs/<run>/ に残す。
// 使い方: drive.mjs <journey.mjs> [key=value ...]
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
  cwd: dirname(fileURLToPath(import.meta.url)),
  encoding: "utf8",
}).trim();
const web = join(root, "frontend/apps/web");
// up が取った slot のポートと Compose project を環境変数へ入れる。e2e/support/environment.ts と docker compose がそれを読む。
const slotFile = join(root, "build/verify/stack/slot.env");
if (!existsSync(slotFile)) {
  console.error("build/verify/stack/slot.env がありません。stack.sh up を実行してください。");
  process.exit(2);
}
for (const [, key, value] of readFileSync(slotFile, "utf8").matchAll(/^export ([A-Z_0-9]+)=(.*)$/gmu)) process.env[key] = value;
const require = createRequire(join(web, "package.json"));
const { chromium, expect, request } = require("@playwright/test");
const e2e = (file) => import(pathToFileURL(join(web, "e2e", file)).href);
// 資格情報と決済代行の URL は .env.test から e2e/support/environment.ts が読み、なければ止まる。
const { chooseSeededTenant, idpOrigin, signInOnKeycloak, webOrigin } = await e2e("support/environment.ts");
const { chargeRequestCount, failChargesFor } = await e2e("support/payment-gateway.ts");
const { listPayments, readJson } = await e2e("support/api.ts");
const { uniqueCode } = await e2e("support/fixtures.ts");
const { OrderCreatePage } = await e2e("page-objects/order-create-page.ts");
const { OrderListPage } = await e2e("page-objects/order-list-page.ts");
const { OrderDetailPage } = await e2e("page-objects/order-detail-page.ts");
const helpers = { listPayments, readJson, uniqueCode, ...(await import("./seeded.mjs")) };
/**
 * 画面ごとのページオブジェクト（e2e/page-objects/order-*-page.ts）。page ごとに作る。
 * @param {import("@playwright/test").Page} target
 * @returns {{ create: import("../../../../frontend/apps/web/e2e/page-objects/order-create-page.ts").OrderCreatePage,
 *   list: import("../../../../frontend/apps/web/e2e/page-objects/order-list-page.ts").OrderListPage,
 *   detail: import("../../../../frontend/apps/web/e2e/page-objects/order-detail-page.ts").OrderDetailPage }}
 */
const screensOf = (target) => ({
  create: new OrderCreatePage(target),
  list: new OrderListPage(target),
  detail: new OrderDetailPage(target),
});

const [journeyArg, ...rest] = process.argv.slice(2);
if (journeyArg === undefined) {
  console.error("使い方: drive.mjs <journey.mjs> [key=value ...]");
  process.exit(2);
}
const params = Object.fromEntries(rest.map((pair) => pair.split(/=(.*)/su).slice(0, 2)));
const baseURL = webOrigin;

const journeyPath = resolve(journeyArg);
const name = basename(journeyPath, ".mjs");
const stamp = new Date().toISOString().replace(/[-:]/gu, "").replace(/\..*/u, "Z");
const runDir = join(root, "build/verify/runs", `${stamp}-${name}`);
mkdirSync(runDir, { recursive: true });
const log = (file, line) => appendFileSync(join(runDir, file), `${line}\n`);

function psql(input, vars = {}) {
  const args = ["compose", "-f", "docker/compose-test.yml", "--profile", "e2e", "exec", "-T", "postgres",
    "psql", "-U", "demo", "-d", "demo", "-v", "ON_ERROR_STOP=1", "-qtA"];
  for (const [key, value] of Object.entries(vars)) args.push("-v", `${key}=${value}`);
  return execFileSync("docker", args, { cwd: root, encoding: "utf8", input }).trim();
}
// 業務の表は RLS でテナントごとに分かれ、テナントを設定しない読み取りは失敗する（ADR-107）。
// ログインの後に選ぶテナントを、doctor と同じ SQL で名前から引く。
const tenant = psql(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "seeded-tenant.sql"), "utf8"));
if (!/^[0-9a-f-]{36}$/u.test(tenant)) {
  console.error(`ログインの後に選ぶテナントを tenancy.m_tenant から引けません（${JSON.stringify(tenant)}）。stack.sh doctor を実行してください。`);
  process.exit(1);
}
// アプリのロール demo は業務のスキーマを読めない（ADR-094）。payment_module は payment と ordering を読める。
// 値は psql の変数（vars）で渡し、クエリの中で :'name' と書く。読み取り専用は誤操作の防止で、クエリの中で解除できる。
function sql(query, vars = {}) {
  const input = `SET ROLE payment_module;\nSET app.current_tenant = '${tenant}';\nSET default_transaction_read_only = on;\n${query};\n`;
  const out = psql(input, vars);
  log("sql.log", `> ${query} ${JSON.stringify(vars)}\n${out}`);
  return out;
}
// テナントを取り違えると、件数が 0 であることの確かめが黙って通るので、テナントの代表の注文があることを先に確かめる。
if (sql("select count(*) from ordering.t_order where customer_order_code like 'SEED-C0%'") === "0") {
  console.error(`テナント ${tenant} に代表の注文（SEED-C0*）がありません。stack.sh doctor を実行してください。`);
  process.exit(1);
}

const browser = await chromium.launch();
const context = await browser.newContext({ baseURL, locale: "ja-JP", viewport: { width: 1280, height: 900 } });
// compose-test には Collector がないので、E2E と同じく /collect を 202 で返す（e2e/support/each-test.ts）。
await context.route("**/collect", (route) => route.fulfill({ status: 202 }));
await context.tracing.start({ screenshots: true, snapshots: true });
context.on("page", (page) => watch(page));
function watch(page) {
  page.on("console", (message) => log("console.log", `[${message.type()}] ${message.text()}`));
  page.on("pageerror", (error) => log("console.log", `[pageerror] ${error.message}`));
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin === baseURL && url.pathname.startsWith("/api/")) {
      log("network.log", `${response.request().method()} ${url.pathname}${url.search} ${response.status()}`);
    }
  });
}
const page = await context.newPage();

let stepNo = 0;
async function step(label, target = page) {
  stepNo += 1;
  const prefix = `${String(stepNo).padStart(2, "0")}-${label}`;
  await target.screenshot({ path: join(runDir, `${prefix}.png`), fullPage: true });
  writeFileSync(join(runDir, `${prefix}.aria.yml`), `${await target.locator("body").ariaSnapshot()}\n`);
  log("steps.log", `${prefix} ${target.url()}`);
}

// 決済の欄が自分で読み直して文言を変えるのを、画面を読み直さずに待つ。
function expectPaymentText(target, text) {
  const detail = screensOf(target).detail;
  return expect(detail.paymentStatus).toHaveText(text, { timeout: detail.paymentTextTimeoutMs });
}

const gateway = {
  chargeCount: (orderId) => chargeRequestCount(context.request, orderId),
  failChargesFor: (orderId, failure) => failChargesFor(context.request, orderId, failure),
};


async function login(target = page) {
  await target.goto("/oauth2/authorization/web");
  await signInOnKeycloak(target);
  // test-user は 2 つのテナントに属するので、ログインの後にテナントを選ぶ。選んだ後にトップページへ戻る。
  await chooseSeededTenant(target);
}

const result = { journey: journeyPath, params, startedAt: new Date().toISOString(), status: "passed", records: {} };
try {
  const journey = await import(pathToFileURL(journeyPath).href);
  // ログインそのものを確かめる journey は export const login = false で自分でログインする。
  if (journey.login !== false) await login();
  await journey.default({
    page, context, expect, step, gateway, sql, login, helpers, screensOf, expectPaymentText, params, webOrigin, idpOrigin,
    request,
    record: (key, value) => (result.records[key] = value),
  });
} catch (error) {
  result.status = "failed";
  result.error = String(error?.stack ?? error);
  await page.screenshot({ path: join(runDir, "failure.png"), fullPage: true }).catch(() => {});
}
// trace は Cookie を含む。build/ は Git から除外され、片付けで破棄する環境の Cookie である。
await context.tracing.stop({ path: join(runDir, "trace.zip") }).catch((error) => (result.traceError = String(error)));
await browser.close().catch(() => {});
result.finishedAt = new Date().toISOString();
writeFileSync(join(runDir, "result.json"), `${JSON.stringify(result, null, 2)}\n`);
console.log(`${result.status}: ${runDir}`);
if (result.status !== "passed") {
  console.error(result.error);
  process.exit(1);
}
