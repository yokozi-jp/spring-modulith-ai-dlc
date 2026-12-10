import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { lintProcessTimeoutMs, lintWorkerTimeoutMs } from "./timeouts.js";

/** @typedef {{ filename: string, code: string, message: string, help?: string, labels: { span: { line: number } }[] }} Diagnostic */

const frontendRoot = fileURLToPath(new URL("..", import.meta.url));

export const appDirectory = "apps/web";
export const uiDirectory = "packages/ui";
// fixture だけの 2 つ目のアプリ。実物のアプリはまだ 1 つなので、apps/web の設定を複製して apps/* の override が別のアプリにも効くことを確かめる（ADR-092）。
export const secondAppDirectory = "apps/sample";
/** @type {Record<string, string>} */
const configSource = { [secondAppDirectory]: appDirectory };

// lint/fixtures の下に fixture を持つ package と、その設定のために複製するファイル。
// ponytail: package の一覧と複製するファイルを手で書く。package が増えて手間になったら、lint/fixtures の下を巡る形にする。
// components.json は、shadcn の規則が @frontend/ui の部品を認識する設定なので、実物を複製する。
/** @type {Record<string, string[]>} */
const packageFiles = {
  [appDirectory]: [
    "vite.config.ts",
    "tsconfig.json",
    "package.json",
    "components.json",
    "src/style.css",
  ],
  [secondAppDirectory]: ["tsconfig.json", "package.json"],
  "packages/api": ["tsconfig.json", "package.json"],
  "packages/delivery": ["tsconfig.json", "package.json"],
  [uiDirectory]: [
    "vite.config.ts",
    "tsconfig.json",
    "package.json",
    "components.json",
    "src/style.css",
  ],
};

// fixture を置くディレクトリ。アプリだけ、Playwright の e2e/ にも fixture を持つ。
const fixtureDirectories = [
  ...Object.keys(packageFiles).map((packageDirectory) => `${packageDirectory}/src`),
  `${appDirectory}/e2e`,
];

/** @param {string} directory */
const copyFixtures = (directory) => {
  for (const fixtureDirectory of fixtureDirectories) {
    cpSync(
      path.join(frontendRoot, "lint/fixtures", fixtureDirectory),
      path.join(directory, fixtureDirectory),
      { recursive: true },
    );
  }
};

/** @param {string} directory */
const copyProjectConfig = (directory) => {
  for (const file of ["vite.config.ts", "package.json", "tsconfig.base.json"]) {
    cpSync(path.join(frontendRoot, file), path.join(directory, file));
  }
  for (const [packageDirectory, files] of Object.entries(packageFiles)) {
    for (const file of files) {
      cpSync(
        path.join(frontendRoot, configSource[packageDirectory] ?? packageDirectory, file),
        path.join(directory, packageDirectory, file),
      );
    }
  }
  mkdirSync(path.join(directory, "lint"));
  /** @type {string[]} */
  const lintFiles = readdirSync(path.join(frontendRoot, "lint"));
  for (const file of lintFiles.filter((name) => /^[^.]+\.js$/u.test(name))) {
    cpSync(path.join(frontendRoot, "lint", file), path.join(directory, "lint", file));
  }
};

/** @param {string} directory */
const linkDependencies = (directory) => {
  for (const base of [".", ...Object.keys(packageFiles)]) {
    symlinkSync(
      path.join(frontendRoot, configSource[base] ?? base, "node_modules"),
      path.join(directory, base, "node_modules"),
    );
  }
};

/**
 * @param {string} directory 複製した frontend/
 * @param {string} cwd directory からの相対パス
 * @param {string[]} targets directory からの相対パス
 * @returns {Diagnostic[]}
 */
const runLint = (directory, cwd, targets) => {
  // vp lint をプロセスとして起動しプロジェクトの設定と plugin を読み込むため、所要時間は CPU の空きに比例する。
  /** @type {{ error?: Error, status: number | null, stderr: string, stdout: string }} */
  const { error, status, stderr, stdout } = spawnSync(
    "vp",
    ["lint", ...targets.map((target) => path.join(directory, target)), "--format", "json"],
    {
      cwd: path.join(directory, cwd),
      encoding: "utf8",
      // 複製先に version.txt はない。シェルで有効にしていても、アプリの設定には無効を読ませる。
      // better-tailwindcss は class の照会を worker に任せ、30 秒で打ち切る。負荷が高いと、打ち切られた規則は診断を出さずに通る。
      env: {
        ...process.env,
        FRONTEND_OTEL_ENABLED: "false",
        SYNCKIT_TIMEOUT: String(lintWorkerTimeoutMs),
      },
      timeout: lintProcessTimeoutMs,
    },
  );
  if (error) {
    throw error;
  }
  if (stdout === "") {
    throw new Error(`vp lint が結果を出しませんでした（終了コード ${status}）。${stderr}`);
  }
  /** @type {{ diagnostics: Diagnostic[] }} */
  const report = JSON.parse(stdout);
  const pluginError = report.diagnostics.find(({ message }) =>
    message.startsWith("Error running JS plugin"),
  );
  if (pluginError) {
    throw new Error(`JS plugin が失敗しました。${pluginError.filename}: ${pluginError.message}`);
  }
  return report.diagnostics;
};

/**
 * overrides の files は設定ファイルの場所からの相対パスで照合される。
 * そのため実際の設定と各 package の設定を一時ディレクトリへ複製し、fixture をその package の src に置いて lint する。
 * @param {string} cwd 一時ディレクトリからの相対パス。"." はルート、appDirectory はアプリの dir
 * @param {string[]} [targets] 一時ディレクトリからの相対パス。省略すると全 package の fixture を lint する
 * @returns {Diagnostic[]}
 */
export const lintFixtureProject = (cwd, targets = fixtureDirectories) => {
  const temporary = mkdtempSync(path.join(tmpdir(), "frontend-lint-config-"));
  // アプリの設定は、リポジトリ直下に見立てた 3 つ上の .env を読む。frontend/ の 1 つ上を空の一時ディレクトリにして、/tmp の .env を読ませない。
  const directory = path.join(temporary, "frontend");
  mkdirSync(directory);

  try {
    copyProjectConfig(directory);
    copyFixtures(directory);
    linkDependencies(directory);
    return runLint(directory, cwd, targets);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
};
