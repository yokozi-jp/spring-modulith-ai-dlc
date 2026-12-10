// oxlint-disable max-lines -- lint と fmt の設定を 1 つの defineConfig に集める正本のため、行数で分割しない。
import playwright from "eslint-plugin-playwright";
import { rules as storybookPluginRules } from "eslint-plugin-storybook";
import { defineConfig } from "vite-plus";

import { lintTestTimeoutMs } from "./lint/timeouts.js";

const restrictedHtmlProperties = [
  "innerHTML",
  "outerHTML",
  "insertAdjacentHTML",
  "createContextualFragment",
  "setHTMLUnsafe",
  "parseHTMLUnsafe",
  "DOMParser",
  "srcdoc",
].map((property) => ({ property, message: "Use React children or textContent instead." }));

// override の option は前の指定とマージされず置き換わるため、禁止の一覧を定数に分けて override ごとに組み合わせる。
const htmlSinkGlobals = [{ name: "DOMParser", message: "Do not parse arbitrary HTML." }];
const apiMessage = "Use the generated API client from @frontend/api.";
const japaneseTitle = String.raw`[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]`;

const mockMessage = "Use MSW, vi.spyOn or vi.stubGlobal instead of module mocks.";
const waitMessage =
  "Use findBy or waitFor from Testing Library, expect.poll, or createGate from src/testing/gate.ts.";
const snapshotMessage =
  "Assert the value the user sees with toStrictEqual, toHaveTextContent or toHaveAccessibleName instead of a snapshot.";
// 規則は expect の chain 全体と一致させるため、soft、not、resolves、rejects の付いた形も並べる。expect.soft(x) の chain は soft. で始まる。
const snapshotModifiers = ["", "not.", "resolves.", "rejects.", "resolves.not.", "rejects.not."];
const snapshotMatchers = Object.fromEntries(
  ["", "soft."].flatMap((soft) =>
    snapshotModifiers.flatMap((modifier) =>
      [
        "toMatchSnapshot",
        "toMatchInlineSnapshot",
        "toThrowErrorMatchingSnapshot",
        "toThrowErrorMatchingInlineSnapshot",
        "toMatchFileSnapshot",
      ].map((matcher) => [`${soft}${modifier}${matcher}`, snapshotMessage]),
    ),
  ),
);
const networkGlobals = ["fetch", "XMLHttpRequest"].map((name) => ({ name, message: apiMessage }));
const htmlSinkProperties = [
  ...restrictedHtmlProperties,
  { object: "document", property: "write", message: "Do not write HTML directly." },
  { object: "document", property: "writeln", message: "Do not write HTML directly." },
  {
    property: "getAsString",
    message: "Do not read the string value of a DataTransferItem. Read dataTransfer.files only.",
  },
];
const networkProperties = [
  { object: "window", property: "fetch", message: apiMessage },
  { object: "globalThis", property: "fetch", message: apiMessage },
];
interface ImportPattern {
  group: string[];
  importNames?: string[];
  message: string;
}

const sharedLayerImports: ImportPattern = {
  group: ["@/features/**", "@/routes/**", "@/routeTree.gen"],
  message: "Shared code must not depend on features or routes.",
};
// アプリの共有層を上から段に分ける。同じ段の層どうしと、上の段の層は参照しない。lib は最下層である。
const appLayerTiers = [["components", "api"], ["i18n"], ["lib"]] as const;
type AppLayer = (typeof appLayerTiers)[number][number];
const layerImports = (layer: AppLayer): ImportPattern => {
  const tier = appLayerTiers.findIndex((layers) => (layers as readonly AppLayer[]).includes(layer));
  const forbidden = appLayerTiers
    .slice(0, tier + 1)
    .flat()
    .filter((other) => other !== layer);
  return {
    group: [
      ...sharedLayerImports.group,
      ...forbidden.flatMap((other) => [`@/${other}`, `@/${other}/**`]),
    ],
    message: `${layer} must not depend on ${[...forbidden, "features", "routes"].join(", ")}.`,
  };
};
// components と lib が使える @frontend/api の入口は api-error、csrf、unauthorized-redirect だけである。送信とデータの取得は route と feature が行う。
const frontendApiEntryImports: ImportPattern = {
  group: [
    "@frontend/api/**",
    "!@frontend/api/api-error",
    "!@frontend/api/csrf",
    "!@frontend/api/unauthorized-redirect",
  ],
  message:
    "Use only @frontend/api/api-error, @frontend/api/csrf and @frontend/api/unauthorized-redirect here.",
};
const featureImports = {
  group: ["@/routes/**", "@/routeTree.gen"],
  message: "Use getRouteApi instead of importing a route.",
};
// useQueryClient は cache を読むために許す（書き込みは下の cacheWriteProperties が禁じる）。
const queryHookImports: ImportPattern = {
  group: ["@tanstack/react-query"],
  importNames: [
    "useQuery",
    "useMutation",
    "useSuspenseQuery",
    "useInfiniteQuery",
    "useSuspenseInfiniteQuery",
    "useQueries",
    "useSuspenseQueries",
  ],
  message:
    "Call the generated use<Operation>() or use<Operation>Suspense() from @frontend/api/endpoints/<tag>/<tag>.",
};
const dataAccessImports = [
  queryHookImports,
  {
    group: ["@frontend/api/api-fetch"],
    message:
      "Call the generated hooks from @frontend/api/endpoints/<tag>/<tag> instead of apiFetch.",
  },
];
const cacheWriteMessage =
  "Write the query cache only in src/api. Mutations refetch through the MutationCache onSettled in src/api/query-client.ts.";
// ponytail: clear は Set や user-event にもあるため、queryClient という名前の変数に限る。別の名前の変数と context.queryClient.clear() は見逃す。
const cacheWriteProperties = [
  ...[
    "setQueryData",
    "setQueriesData",
    "invalidateQueries",
    "removeQueries",
    "resetQueries",
    "refetchQueries",
    "cancelQueries",
  ].map((property) => ({ property, message: cacheWriteMessage })),
  { object: "queryClient", property: "clear", message: cacheWriteMessage },
];
// 同じ feature の画面、component、Hook は、alias と、feature の直下の ./ の両方で禁じる。../ は import/no-relative-parent-imports が禁じる。
const pageGlobs = ["@/features/*/pages/**", "./pages/**"];
const componentGlobs = ["@/features/*/components/**", "./components/**"];
const hookGlobs = ["@/features/*/hooks/**", "./hooks/**"];
const featureUiImports = {
  group: [...pageGlobs, ...componentGlobs, ...hookGlobs],
  message: "Do not depend on the feature's pages, components or Hooks from a module.",
};
const reactImports = {
  group: ["react", "react/**", "react-dom", "react-dom/**", "react-i18next"],
  message: "Do not use React here (docs/frontend/file-roles/feature-module.md).",
};
// ponytail: React に依存する package を名前で列挙する。新しい React 依存の package を足したら、ここにも足す。
const reactLibraryImports = {
  group: ["@tanstack/react-*", "@frontend/ui/**", "lucide-react"],
  message:
    "A feature module must not use React libraries (docs/frontend/file-roles/feature-module.md).",
};
const hookImports = {
  group: [...pageGlobs, ...componentGlobs, "@/components/**"],
  message: "A feature Hook must not depend on pages or components.",
};
const baseUiImports = {
  group: ["@base-ui/**"],
  message: "Import UI primitives from @frontend/ui (ADR-025).",
};
const testOnlyImports = {
  group: ["msw", "msw/**", "@frontend/api/mocks/**", "@/testing/**", "@testing-library/**"],
  message: "Use test-only modules only in test files and src/testing.",
};
// no-restricted-imports は静的な import に加えて import("@grafana/...") も検出する（lint/fixtures の telemetry-sdk.ts で確かめている）。
const telemetrySdkImports = {
  group: ["@grafana/*"],
  message: "Call the telemetry SDK only through src/lib/telemetry.ts (ADR-068).",
};

// eslint-plugin-playwright の規則は全部 error にし、合わない規則だけを下で off にする。
// 版を上げて増えた規則も error で入る。Oxlint の category を全部 error にしているのと同じ考え方である（ADR-034）。
const playwrightRules = Object.fromEntries(
  Object.keys(playwright.rules).map((name): [string, "error"] => [`playwright/${name}`, "error"]),
);
// eslint-plugin-storybook も同じく全部 error にする。廃止された規則は外す。
const storybookRules = Object.fromEntries(
  Object.entries(storybookPluginRules)
    .filter(([, rule]) => rule.meta?.deprecated !== true)
    .map(([name]): [string, "error"] => [`storybook/${name}`, "error"]),
);
const pageObjectMessage =
  "A page object must not assert. Return a Locator and call expect in the spec (docs/e2e/testing-strategy.md#ページオブジェクト).";

// 通知は lib/notice.ts の関数から出し、Toast の manager を画面から直接呼ばない（ADR-154）。
const toastImports = {
  group: ["@frontend/ui/toast"],
  message:
    "Raise notices with noticeCallbacks from @/lib/notice. Only src/lib/notice.ts and src/routes/__root.tsx (the Toaster) import @frontend/ui/toast (ADR-154).",
};
/** 一部のファイルにだけ許す禁止を、禁止の一覧から外す。 */
const without = (patterns: ImportPattern[], allowed: ImportPattern): ImportPattern[] =>
  patterns.filter((pattern) => pattern !== allowed);
const productionBaseline = [baseUiImports, testOnlyImports, telemetrySdkImports, toastImports];
// 領域の制限を、テストにも戻すために分けて持つ。テスト用部品はテストなので許す。
const testBaseline = without(productionBaseline, testOnlyImports);
// apps/*/src の本番のコードが共通に持つ禁止。層ごとの override は、これに層の禁止を足す。
const appBaseImports = [...dataAccessImports, ...productionBaseline];
// option は override ごとに置き換わるので、領域の制限と共通の制限を一緒に渡す。
const restrictedImports = (
  patterns: ImportPattern[],
): { "no-restricted-imports": ["error", { patterns: ImportPattern[] }] } => ({
  "no-restricted-imports": ["error", { patterns }],
});
const sharedLayerPatterns = {
  api: [layerImports("api")],
  i18n: [layerImports("i18n")],
  components: [layerImports("components"), frontendApiEntryImports],
  lib: [layerImports("lib"), frontendApiEntryImports],
};
// 本番のコードでは、生成の Hook を通さないデータの取得も禁じる。api は生成の Hook と apiFetch を持つので足さない。
// components と lib は frontendApiEntryImports が api-fetch を禁じるので、Query の Hook の禁止だけを足す（重ねると同じ import を 2 回報告する）。
const productionLayerPatterns = {
  api: sharedLayerPatterns.api,
  i18n: [...sharedLayerPatterns.i18n, ...dataAccessImports],
  components: [...sharedLayerPatterns.components, queryHookImports],
  lib: [...sharedLayerPatterns.lib, queryHookImports],
};

const featurePatterns = [featureImports, ...appBaseImports];

// better-tailwindcss の規則。entryPoint を option で渡すため、規則の一覧をここに持つ。
const tailwindRuleNames = [
  "enforce-consistent-class-order",
  "no-deprecated-classes",
  "no-duplicate-classes",
  "no-unnecessary-whitespace",
  "no-conflicting-classes",
  "enforce-canonical-classes",
];

// packages/ui の部品は重なりと読み込みの表示を持つため、アプリだけに効かせる。
const restrictedAppClasses = [
  {
    pattern: String.raw`^(?:\S+:)?-?space-[xy]-`,
    message: "Use flex with gap-* on the parent instead of space-x-* or space-y-*.",
  },
  {
    pattern: String.raw`^(?:\S+:)?-?z-`,
    message: "Do not set z-index in the app. Use a @frontend/ui component that owns the stacking.",
  },
  {
    pattern: String.raw`^(?:\S+:)?group-data-\[state=`,
    message:
      "Do not style by the sidebar state in the app. Use a @frontend/ui component that owns the icon strip layout, such as SidebarIdentity.",
  },
  {
    pattern: String.raw`^(?:\S+:)?animate-pulse$`,
    message:
      "Show the loading state with text in an <output> (RoutePending) instead of animate-pulse.",
  },
];

const webStyleEntryPoint = `${import.meta.dirname}/apps/web/src/style.css`;

// entryPoint の相対パスは cwd 基準で、vp run -r は package の dir で走るため解決しない。呼び出し側は設定ファイルの場所から作った絶対パスを渡す（ADR-092）。
const tailwindRules = (entryPoint: string): Record<string, ["error", { entryPoint: string }]> =>
  Object.fromEntries(
    tailwindRuleNames.map((name): [string, ["error", { entryPoint: string }]] => [
      `better-tailwindcss/${name}`,
      ["error", { entryPoint }],
    ]),
  );

// 生成物。整形と静的解析から除外する。
const generatedFiles = ["apps/*/src/routeTree.gen.ts", "packages/api/src/generated/**"];
// lint 設定のテストが使う、違反を含む fixture。通常の整形、静的解析から外す。
// MSW が生成する Service Worker。手で書かない。
const lintFixtures = ["lint/fixtures/**", "apps/*/storybook/public/mockServiceWorker.js"];

export default defineConfig({
  test: { testTimeout: lintTestTimeoutMs, exclude: ["**/node_modules/**", "**/fixtures/**"] },
  fmt: { ignorePatterns: [...generatedFiles, ...lintFixtures], sortImports: true },
  lint: {
    ignorePatterns: [...generatedFiles, ...lintFixtures],
    categories: {
      correctness: "error",
      suspicious: "error",
      pedantic: "error",
      perf: "error",
      style: "error",
      restriction: "error",
    },
    plugins: [
      "eslint",
      "unicorn",
      "typescript",
      "oxc",
      "react",
      "import",
      "vitest",
      "jsx-a11y",
      "promise",
    ],
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "local-security", specifier: "./lint/local-security.js" },
      { name: "disable-reason", specifier: "./lint/disable-reason.js" },
      { name: "shadcn", specifier: "@shadcn/lint" },
      { name: "better-tailwindcss", specifier: "eslint-plugin-better-tailwindcss" },
      { name: "tailwind-classes", specifier: "./lint/tailwind-classes.js" },
      { name: "feature-boundaries", specifier: "./lint/feature-boundaries.js" },
      { name: "ui-composition", specifier: "./lint/ui-composition.js" },
      { name: "react-rules", specifier: "./lint/react-rules.js" },
      { name: "function-style", specifier: "./lint/function-style.js" },
      { name: "generated-api", specifier: "./lint/generated-api.js" },
      { name: "component-props", specifier: "./lint/component-props.js" },
      { name: "test-queries", specifier: "./lint/test-queries.js" },
      { name: "testing-library", specifier: "eslint-plugin-testing-library" },
      { name: "playwright", specifier: "eslint-plugin-playwright" },
      { name: "storybook", specifier: "eslint-plugin-storybook" },
      { name: "e2e", specifier: "./lint/e2e-rules.js" },
    ],
    rules: {
      "react/react-in-jsx-scope": "off",
      "react/forbid-component-props": "off",
      "react/jsx-filename-extension": ["error", { extensions: [".jsx", ".tsx"] }],
      "react/jsx-max-depth": "off",
      "react/jsx-props-no-spreading": "off",
      "import/no-default-export": "error",
      "import/no-named-export": "off",
      "import/prefer-default-export": "off",
      "import/exports-last": "off",
      "import/group-exports": "off",
      "import/no-unassigned-import": ["error", { allow: ["**/*.css"] }],
      "oxc/no-async-await": "off",
      "oxc/no-optional-chaining": "off",
      "oxc/no-rest-spread-properties": "off",
      "no-void": ["error", { allowAsStatement: true }],
      // settings の jsx-a11y.components で Link を a に対応づけた組。
      "jsx-a11y/anchor-is-valid": ["error", { specialLink: ["to"] }],
      "no-undefined": "off",
      // 手元ではルートの node_modules の @types に届いて通り、CI では TS2688 で落ちる。Node の型は vite-plus/client から入る。
      "typescript/triple-slash-reference": ["error", { types: "never" }],
      "typescript/explicit-function-return-type": ["error", { allowExpressions: true }],
      "typescript/explicit-module-boundary-types": "off",
      "typescript/prefer-readonly-parameter-types": "off",
      "typescript/promise-function-async": "off",
      "capitalized-comments": "off",
      "func-style": ["error", "expression"],
      "react/function-component-definition": [
        "error",
        { namedComponents: "arrow-function", unnamedComponents: "arrow-function" },
      ],
      "id-length": ["error", { exceptions: ["t"] }],
      "no-underscore-dangle": ["error", { allow: ["__TELEMETRY_ENABLED__", "__TELEMETRY_APP__"] }],
      "max-lines-per-function": "off",
      "no-duplicate-imports": ["error", { allowSeparateTypeImports: true }],
      "no-magic-numbers": "off",
      "no-ternary": "off",
      "one-var": "off",
      "sort-imports": "off",
      "sort-keys": "off",
      "vitest/no-conditional-in-test": "off",
      "vitest/no-hooks": "off",
      "vitest/no-importing-vitest-globals": "off",
      "vitest/prefer-called-times": "off",
      "vitest/prefer-describe-function-title": "off",
      "vitest/prefer-expect-assertions": "off",
      "vitest/prefer-lowercase-title": "off",
      "vitest/prefer-strict-boolean-matchers": "off",
      "vitest/prefer-to-be-truthy": "off",
      "vitest/require-hook": "off",
      "vitest/require-test-timeout": "off",
      "vite-plus/prefer-vite-plus-imports": "error",
      "react/no-danger": "error",
      "vitest/no-restricted-matchers": ["error", snapshotMatchers],
      "vitest/no-restricted-vi-methods": [
        "error",
        { mock: mockMessage, doMock: mockMessage, waitFor: waitMessage, waitUntil: waitMessage },
      ],
      "no-restricted-imports": ["error", { patterns: productionBaseline }],
      "no-restricted-globals": ["error", ...htmlSinkGlobals, ...networkGlobals],
      "no-restricted-properties": ["error", ...htmlSinkProperties, ...networkProperties],
      "local-security/no-jsx-srcdoc": "error",
      "local-security/no-data-transfer-html": "error",
      "disable-reason/require-disable-reason": "error",
      "feature-boundaries/no-cross-feature-import": "error",
      // 型だけの import も循環に数える。既定は型を無視する。
      "import/no-cycle": ["error", { ignoreTypes: false }],
      "ui-composition/no-button-in-link": "error",
      "function-style/arrow-only": "error",
      "react-rules/no-effect": "error",
      "react-rules/no-memoization": "error",
      "component-props/no-props-parameter": "error",
      "component-props/boolean-prop-name": "error",
      "component-props/inline-props-type": "error",
      "generated-api/no-mutation-callbacks-in-options": "error",
      "generated-api/require-mutation-notice": "error",
      "test-queries/no-test-id": "error",
      // nursery の規則はカテゴリ指定で有効にならないため、個別に有効にする。
      "no-unreachable-loop": "error",
      // テスト名は日本語で書く。describe だけは、空白を含まない 1 語のコードの名前も許す（docs/frontend/testing.md）。
      "vitest/valid-title": [
        "error",
        {
          mustMatch: {
            it: japaneseTitle,
            test: japaneseTitle,
            describe: `${japaneseTitle}|^\\S+$`,
          },
          // 「〜こと」で終わる title は振る舞いではなく要件の箇条書きになる。「〜する」「〜を返す」で書く。
          mustNotMatch: { it: "こと$", test: "こと$" },
        },
      ],
      "shadcn/no-restyle": ["error", { allow: ["layout"] }],
      "shadcn/no-raw-colors": "error",
      "shadcn/no-arbitrary-values": ["error", { allow: ["layout"] }],
      "shadcn/no-inline-styles": "error",
      "shadcn/require-static-classes": "error",
      "shadcn/no-unknown-classes": "error",
      "tailwind-classes/no-dynamic-class-name": "error",
    },
    // 同じ rule を指定する override は、後に一致したものの option だけが効く。
    // 正しさは override の並び順と、option が置き換わることに依存する。並べ替えるときは lint/lint-config.test.js で確かめる。
    overrides: [
      // アプリごとの CSS を指す（ADR-092）。
      {
        files: ["apps/web/**"],
        rules: {
          ...tailwindRules(webStyleEntryPoint),
          "ui-composition/no-raw-element": "error",
          "better-tailwindcss/no-restricted-classes": [
            "error",
            { entryPoint: webStyleEntryPoint, restrict: restrictedAppClasses },
          ],
        },
      },
      {
        files: [
          "apps/*/src/**/*.test.{ts,tsx}",
          "apps/*/src/testing/**",
          "packages/*/src/**/*.test.{ts,tsx}",
          "packages/*/src/testing/**",
        ],
        rules: {
          "testing-library/await-async-queries": "error",
          "testing-library/await-async-utils": "error",
          "testing-library/no-container": "error",
          "testing-library/no-manual-cleanup": "error",
          "testing-library/no-node-access": "error",
          "testing-library/no-unnecessary-act": "error",
          "testing-library/no-wait-for-multiple-assertions": "error",
          "testing-library/no-wait-for-side-effects": "error",
          "testing-library/prefer-find-by": "error",
          "testing-library/prefer-screen-queries": "error",
          "testing-library/prefer-user-event": "error",
        },
      },
      // Vitest は globals を渡さないので、Testing Library の自動 cleanup が効かない。each-test.ts の cleanup() が唯一の後片付けである。
      {
        files: ["apps/*/src/testing/each-test.ts", "packages/*/src/testing/each-test.ts"],
        rules: { "testing-library/no-manual-cleanup": "off" },
      },
      // default export を読む道具のファイル。Vite、Playwright、Orval は設定の default export を、Oxlint は jsPlugin の module の default export を読む。
      {
        files: ["**/*.config.ts", "lint/*.js"],
        rules: { "import/no-default-export": "off" },
      },
      // 道具の設定は Node で読まれ、配信物に入らない。src の下の *.config.ts は配信物に入るので外さない。
      {
        files: ["**/*.config.ts"],
        excludeFiles: ["**/src/**"],
        rules: { "import/no-nodejs-modules": "off" },
      },
      // Storybook は story の meta と、storybook/ の設定を default export で読む。
      // story は部品の見本を並べる開発用のファイルで、画面の文言ではないので、文言を直接書く。
      // 書き方は eslint-plugin-storybook の規則に任せる（docs/frontend/storybook.md）。
      {
        files: ["apps/*/storybook/{main,preview}.{ts,tsx}", "**/*.stories.tsx"],
        rules: { "import/no-default-export": "off" },
      },
      {
        files: ["**/*.stories.tsx"],
        rules: { "react/jsx-no-literals": "off", ...storybookRules },
      },
      {
        files: ["lint/**"],
        env: { node: true },
        rules: {
          "no-undef": "error",
          "import/no-nodejs-modules": "off",
          "new-cap": "off",
          "typescript/no-unsafe-assignment": "off",
          "typescript/no-unsafe-call": "off",
          "typescript/no-unsafe-member-access": "off",
        },
      },
      // no-restricted-imports は後の層ごとの override が置き換えるため、この一覧が残るのは routes（routes/__root.tsx を除く）と src の直下のファイルである。
      {
        files: ["apps/*/src/**"],
        rules: {
          "no-restricted-imports": ["error", { patterns: appBaseImports }],
          "no-restricted-properties": [
            "error",
            ...htmlSinkProperties,
            ...networkProperties,
            ...cacheWriteProperties,
          ],
          "generated-api/no-handwritten-query-key": "error",
          "generated-api/no-query-fn-override": "error",
        },
      },
      {
        files: ["apps/*/src/api/**"],
        rules: {
          "no-restricted-properties": ["error", ...htmlSinkProperties, ...networkProperties],
          "generated-api/no-handwritten-query-key": "off",
          "generated-api/no-query-fn-override": "off",
        },
      },
      ...Object.entries(productionLayerPatterns).map(([layer, patterns]) => ({
        files: [`apps/*/src/${layer}/**`],
        rules: restrictedImports([...patterns, ...productionBaseline]),
      })),
      // テレメトリの SDK を呼ぶ唯一のファイル（ADR-068）。
      {
        files: ["apps/*/src/lib/telemetry.ts"],
        rules: restrictedImports([
          ...productionLayerPatterns.lib,
          ...without(productionBaseline, telemetrySdkImports),
        ]),
      },
      // Toast の manager で通知を出す唯一のファイルと、Toaster を置くルート（ADR-154）。
      {
        files: ["apps/*/src/lib/notice.ts"],
        rules: restrictedImports([
          ...productionLayerPatterns.lib,
          ...without(productionBaseline, toastImports),
        ]),
      },
      {
        files: ["apps/*/src/routes/__root.tsx"],
        rules: restrictedImports(without(appBaseImports, toastImports)),
      },
      {
        files: ["apps/*/src/features/**"],
        rules: {
          "no-restricted-imports": ["error", { patterns: featurePatterns }],
          // custom Hook は hooks/ にだけ書く（下の override が hooks/ だけで外す）。
          "react-rules/no-hook-definition": "error",
        },
      },
      {
        files: ["apps/*/src/features/*/hooks/**"],
        rules: {
          "react-rules/no-hook-definition": "off",
          "react-rules/hook-returns-object": "error",
          "no-restricted-imports": ["error", { patterns: [...featurePatterns, hookImports] }],
        },
      },
      // feature の直下の .ts は module で、React を使わない。テストは、後ろのテストの override が制限を置き換える。
      {
        files: ["apps/*/src/features/*/*.ts"],
        rules: {
          "no-restricted-imports": [
            "error",
            { patterns: [...featurePatterns, reactImports, reactLibraryImports, featureUiImports] },
          ],
        },
      },
      // form.ts は @tanstack/react-form を使う。React 本体と画面、component、Hook には依存しない。query は生成の Hook から読み、queries.ts は作らない（ADR-144）。
      {
        files: ["apps/*/src/features/*/form.ts"],
        rules: {
          "no-restricted-imports": [
            "error",
            { patterns: [...featurePatterns, reactImports, featureUiImports] },
          ],
        },
      },
      // Base UI を import できる唯一の package（ADR-025、ADR-092）。ui は api とアプリを package.json に書かないので、層の import 制限は要らない。
      {
        files: ["packages/ui/**"],
        rules: {
          ...tailwindRules(`${import.meta.dirname}/packages/ui/src/style.css`),
          "shadcn/no-restyle": "off",
          "shadcn/no-arbitrary-values": "off",
          "shadcn/require-static-classes": "off",
          "no-restricted-imports": ["error", { patterns: [testOnlyImports, telemetrySdkImports] }],
          "react/only-export-components": "off",
          // shadcn が生成する部品の props（showCloseButton、inset）の名前を、取り込んだまま保つ。
          "component-props/boolean-prop-name": "off",
          // shadcn の部品は、Table と TableRow のように、1 つの file に組みの部品を並べる。
          "react/no-multi-comp": "off",
          // shadcn の部品は上流の書き方（useMemo、useCallback）のまま取り込む。
          "react-rules/no-memoization": "off",
        },
      },
      // fetch と XMLHttpRequest を使える唯一の package（ADR-092）。
      {
        files: ["packages/api/**"],
        rules: {
          "no-restricted-imports": ["error", { patterns: productionBaseline }],
          "no-restricted-globals": ["error", ...htmlSinkGlobals],
          "no-restricted-properties": ["error", ...htmlSinkProperties],
        },
      },
      // 配信の約束は、CloudFront Function へ埋め込める純粋な TypeScript にする（ADR-148）。Vite の API と Node.js のグローバルを使わない。node: の import は import/no-nodejs-modules が止める。
      {
        files: ["packages/delivery/src/**"],
        excludeFiles: ["packages/delivery/src/**/*.test.ts"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                ...productionBaseline,
                {
                  group: ["vite", "vite-plus", "vite-plus/*", "vitest", "vitest/*"],
                  message: "The delivery contract must not depend on Vite or Vitest (ADR-148).",
                },
              ],
            },
          ],
          "no-restricted-globals": [
            "error",
            ...htmlSinkGlobals,
            ...networkGlobals,
            ...["process", "Buffer"].map((name) => ({
              name,
              message: "The delivery contract must not use Node.js globals (ADR-148).",
            })),
          ],
        },
      },
      {
        files: ["apps/*/src/routes/**"],
        rules: {
          "react/only-export-components": "off",
        },
      },
      // この規則は Provider の value を useMemo で包めと指示する。手書きのメモ化は禁じている（ADR-156）。
      {
        files: ["apps/**"],
        rules: { "react/jsx-no-constructed-context-values": "off" },
      },
      // zod の schema の型は入れ子が深く書き下せない。推論なら生成した契約の変更に追随する。
      {
        files: ["apps/*/src/features/*/schemas.ts"],
        rules: { "typescript/explicit-function-return-type": "off" },
      },
      // テストは Node で動き、配信物に入らない。契約のファイルを読み、偽の受け口を立てる。
      // 偽物は、null を返す API（Storage.getItem、204 の Response の本文、ZAP の Java の API）をまねる。
      // src/testing の補助は Storybook がブラウザで読むので、Node の module と null を外さない。
      {
        files: ["**/*.{test,spec}.{ts,tsx,js,jsx}"],
        rules: {
          "react/jsx-no-literals": "off",
          "import/max-dependencies": "off",
          "import/no-nodejs-modules": "off",
          "unicorn/no-null": "off",
        },
      },
      // 全テストの前後の処理は each-test.ts に、1 つのテストの準備は prepare の関数に置く（docs/frontend/testing.md）。
      {
        files: [
          "**/*.{test,spec}.{ts,tsx,js,jsx}",
          "apps/*/src/testing/**",
          "packages/*/src/testing/**",
        ],
        rules: { "vitest/no-hooks": "error", "vitest/require-hook": "error" },
      },
      // setupFiles の hook は全テストに効かせるため、describe の外に置く。
      {
        files: ["apps/*/src/testing/each-test.ts", "packages/*/src/testing/each-test.ts"],
        rules: {
          "vitest/no-hooks": "off",
          "vitest/require-hook": "off",
          "vitest/require-top-level-describe": "off",
        },
      },
      // Playwright Test の API に vitest plugin の規則が当たるため。
      {
        files: ["apps/*/e2e/**"],
        rules: {
          "vitest/consistent-test-filename": "off",
          "vitest/prefer-importing-vitest-globals": "off",
          // hook は playwright/no-hooks と playwright/require-hook が禁じる。vitest の規則は test.use を知らない。
          "vitest/no-hooks": "off",
          "vitest/require-hook": "off",
          // e2e/ は specs、setup、page-objects、support に分かれ、層をまたぐ import は ../ になる。向きは lint/e2e-layout.test.js が検査する。
          "import/no-relative-parent-imports": "off",
          ...playwrightRules,
          // assertion を、画面の確認をまとめた補助（expectLoggedOutPage、openExpectingLogin など）に任せる。
          "playwright/expect-expect": [
            "error",
            { assertFunctionPatterns: ["^expect", "Expecting"] },
          ],
          // try と finally で WireMock のスタブを取り除くテストは、assertion で終われない。assertion があることは expect-expect が確かめる。
          "playwright/prefer-ending-with-an-expect": "off",
          // 1 つのテストが複数の画面にまたがる流れを確かめるため、assertion の数を区切らない。
          "playwright/max-expects": "off",
          // 失敗した時点で止め、壊れた状態のまま後の操作を続けない。
          "playwright/require-soft-assertions": "off",
          // tag で実行を分けない。
          "playwright/require-tags": "off",
          // 1 つのファイルが 1 つの流れを持つため、describe で包まない。
          "playwright/require-top-level-describe": "off",
          // title は日本語で書く（vitest/prefer-lowercase-title と同じ）。
          "playwright/prefer-lowercase-title": "off",
          // a11y.spec.ts は画面と配色の表からテストを作り、title に表の名前を入れる。
          "playwright/no-template-literal-title": "off",
        },
      },
      // spec はページオブジェクトを fixtures.ts の fixture で受け取る。
      {
        files: ["apps/*/e2e/specs/*.spec.ts"],
        rules: {
          "e2e/no-page-object-import": "error",
        },
      },
      // test を @playwright/test から受け取ってよいのは、each-test.ts（全テストの前後の処理）と fixtures.ts（部品）だけである。
      {
        files: ["apps/*/e2e/**"],
        excludeFiles: ["apps/*/e2e/support/each-test.ts", "apps/*/e2e/support/fixtures.ts"],
        rules: {
          "e2e/use-shared-test": "error",
        },
      },
      // setup project はログインと WireMock の初期化をするだけで、確かめることを持たない。
      {
        files: ["apps/*/e2e/setup/*.setup.ts"],
        rules: {
          "playwright/expect-expect": "off",
        },
      },
      // option は override ごとに置き換わるので、共通の制限も一緒に渡す。
      {
        files: ["apps/*/e2e/page-objects/*-page.ts"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              paths: [
                { name: "@playwright/test", importNames: ["expect"], message: pageObjectMessage },
              ],
              patterns: [
                ...productionBaseline,
                // support/ の fixtures.ts や shared-screens.ts は expect を呼ぶので、経由しても spec の外で確かめることになる。型だけの states だけを許す。
                {
                  group: ["../support/*", "!../support/states", "!../support/states.ts"],
                  message: pageObjectMessage,
                },
              ],
            },
          ],
        },
      },
      // option が置き換わるため、テストはここで制限をテスト用部品なしに組み直し、領域ごとの層の制限は、後ろの override が戻す。
      {
        files: [
          "**/*.{test,spec}.{ts,tsx,js,jsx}",
          "apps/*/src/testing/**",
          "apps/*/storybook/**",
          "packages/*/src/testing/**",
        ],
        rules: {
          ...restrictedImports(testBaseline),
          // renderHook の wrapper など、テストの補助の Hook を許す。
          "react-rules/no-hook-definition": "off",
        },
      },
      // 上の override が置き換えた層の制限を、テストにも領域ごとに戻す。テスト用部品は、テストなので許す。
      ...Object.entries({ ...sharedLayerPatterns, features: [featureImports] }).map(
        ([layer, patterns]) => ({
          files: [`apps/*/src/${layer}/**/*.{test,spec}.{ts,tsx,js,jsx}`],
          rules: restrictedImports([...patterns, ...testBaseline]),
        }),
      ),
    ],
    settings: {
      // shadcn の部品を別 package の @frontend/ui から import するため、components.json の alias に加えて import 元でも部品と認識させる（ADR-092）。
      shadcn: { componentImports: ["^@frontend/ui(/|$)"] },
      // JSX の名前から要素への写像。docs/frontend/lint-config.md の「jsx-a11y を部品へ効かせる」を参照。
      "jsx-a11y": {
        components: {
          Link: "a",
          Button: "button",
          Avatar: "span",
          AvatarFallback: "span",
          Badge: "span",
          Breadcrumb: "nav",
          BreadcrumbItem: "li",
          BreadcrumbLink: "a",
          BreadcrumbList: "ol",
          BreadcrumbPage: "span",
          BreadcrumbSeparator: "li",
          Card: "div",
          CardContent: "div",
          DataTable: "div",
          DropdownMenu: "div",
          DropdownMenuContent: "div",
          DropdownMenuGroup: "div",
          DropdownMenuItem: "div",
          DropdownMenuLabel: "div",
          DropdownMenuTrigger: "button",
          Empty: "div",
          EmptyContent: "div",
          EmptyDescription: "p",
          EmptyHeader: "div",
          EmptyTitle: "h2",
          Field: "div",
          FieldError: "div",
          FieldLabel: "label",
          FieldLegend: "legend",
          FieldSet: "fieldset",
          Input: "input",
          Label: "label",
          NativeSelect: "select",
          NativeSelectOption: "option",
          Separator: "div",
          Sheet: "div",
          SheetContent: "div",
          SheetDescription: "p",
          SheetTitle: "h2",
          Sidebar: "div",
          SidebarContent: "div",
          SidebarFooter: "div",
          SidebarHeader: "div",
          SidebarIdentity: "div",
          SidebarGroup: "div",
          SidebarGroupContent: "div",
          SidebarInset: "div",
          SidebarMenu: "ul",
          SidebarMenuButton: "button",
          SidebarMenuItem: "li",
          SidebarProvider: "div",
          SidebarRail: "button",
          SidebarTrigger: "button",
          Table: "table",
          TableBody: "tbody",
          TableCell: "td",
          TableHead: "th",
          TableHeader: "thead",
          TableRow: "tr",
          Toaster: "div",
          Tooltip: "div",
          TooltipContent: "div",
          TooltipProvider: "div",
          TooltipTrigger: "button",
        },
      },
    },
    options: {
      denyWarnings: true,
      reportUnusedDisableDirectives: "error",
      typeAware: true,
      typeCheck: true,
    },
  },
});
