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
// 資格情報は .env.test から e2e/support/environment.ts が読み、なければ止まる。
const { chooseSeededTenant, idpOrigin, signInOnKeycloak, webOrigin } = await e2e("support/environment.ts");
const { TenantsPage } = await e2e("page-objects/tenants-page.ts");
/**
 * 画面ごとのページオブジェクト（e2e/page-objects/）。page ごとに作る。
 * @param {import("@playwright/test").Page} target
 * @returns {{ tenants: import("../../../../frontend/apps/web/e2e/page-objects/tenants-page.ts").TenantsPage }}
 */
const screensOf = (target) => ({ tenants: new TenantsPage(target) });

const [journeyArg, ...rest] = process.argv.slice(2);
if (journeyArg === undefined) {
  console.error("使い方: drive.mjs <journey.mjs> [key=value ...]");
  process.exit(2);
}
const params = Object.fromEntries(rest.map((pair) => pair.split(/=(.*)/su).slice(0, 2)));
const baseURL = webOrigin;

const journeyPath = resolve(journeyArg);
// viewport=<幅>x<高さ> で、journey をスマホの幅などで動かす。既定は 1280x900。画像は別の run のディレクトリに残す。
const viewportMatch = /^([1-9]\d*)x([1-9]\d*)$/u.exec(params.viewport ?? "1280x900");
if (viewportMatch === null) {
  console.error(`viewport は <幅>x<高さ>（例：390x844）で渡してください: ${params.viewport}`);
  process.exit(2);
}
const viewport = { width: Number(viewportMatch[1]), height: Number(viewportMatch[2]) };
const name = basename(journeyPath, ".mjs") + (params.viewport === undefined ? "" : `-${params.viewport}`);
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
// アプリのロール demo は業務のスキーマを読めない（ADR-094）。tenancy_module は tenancy を読める。
// 値は psql の変数（vars）で渡し、クエリの中で :'name' と書く。読み取り専用は誤操作の防止で、クエリの中で解除できる。
function sql(query, vars = {}) {
  const input = `SET ROLE tenancy_module;\nSET app.current_tenant = '${tenant}';\nSET default_transaction_read_only = on;\n${query};\n`;
  const out = psql(input, vars);
  log("sql.log", `> ${query} ${JSON.stringify(vars)}\n${out}`);
  return out;
}
const browser = await chromium.launch();
const context = await browser.newContext({ baseURL, locale: "ja-JP", viewport });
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

// 狭い幅のサイドバーはシートで、開くまで描画されない。閉じていれば開閉ボタンで開く（e2e/support/shared-screens.ts の openUserMenu と同じ）。
async function openSidebar(target = page) {
  const toggle = target.getByRole("button", { name: "メニューを開閉する" });
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
}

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
    page, context, expect, step, sql, login, screensOf, openSidebar, params, viewport, webOrigin, idpOrigin, request,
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
