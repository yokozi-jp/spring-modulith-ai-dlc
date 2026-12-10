// oxlint-disable max-lines -- 実際の設定を fixture に適用した結果を 1 つのファイルに集めるため、行数で分割しない。
import { describe, expect, it } from "vite-plus/test";

import {
  appDirectory,
  lintFixtureProject,
  secondAppDirectory,
  uiDirectory,
} from "./lint-project.js";

const apiDirectory = "packages/api";
const deliveryDirectory = "packages/delivery";
const diagnostics = lintFixtureProject(".");

/**
 * @param {string} file package の src からの相対パス
 * @param {string} [directory] file を置いた package。省略するとアプリ
 * @param {string} [source] package の中の置き場。省略すると src
 */
const codesIn = (file, directory = appDirectory, source = "src") =>
  diagnostics
    .filter((diagnostic) => diagnostic.filename === `${directory}/${source}/${file}`)
    .map((diagnostic) => diagnostic.code);

/**
 * @param {string} file
 * @param {string} code
 * @param {string} [directory]
 */
const countIn = (file, code, directory = appDirectory) =>
  codesIn(file, directory).filter((found) => found === code).length;

/**
 * @param {string} file アプリの src からの相対パス
 * @param {string} code
 * @returns {number[]} code の報告の行番号
 */
const linesIn = (file, code) =>
  diagnostics
    .filter(
      (diagnostic) =>
        diagnostic.filename === `${appDirectory}/src/${file}` && diagnostic.code === code,
    )
    .flatMap((diagnostic) => diagnostic.labels.map(({ span }) => span.line));

/**
 * @param {string} file package の src からの相対パス
 * @returns {(string | undefined)[]} no-restricted-imports の報告の help。patterns の message が入る
 */
const messagesIn = (file) =>
  diagnostics
    .filter(
      (diagnostic) =>
        diagnostic.filename === `${appDirectory}/src/${file}` &&
        diagnostic.code === "eslint(no-restricted-imports)",
    )
    .map((diagnostic) => diagnostic.help);

/** @param {string} file */
const canonicalMessagesOf = (file) =>
  diagnostics
    .filter((diagnostic) => diagnostic.filename.endsWith(file))
    .filter((diagnostic) => diagnostic.code === "better-tailwindcss(enforce-canonical-classes)")
    .map((diagnostic) => diagnostic.message);

describe("fixture に適用したプロジェクトの lint 設定", () => {
  describe("feature 間の境界", () => {
    it("別の feature の静的 import、再 export、動的 import を禁止する", () => {
      expect(
        countIn("features/order/cross-feature.ts", "feature-boundaries(no-cross-feature-import)"),
      ).toBe(3);
    });

    it("feature から route と route tree の import を禁止する", () => {
      expect(countIn("features/order/route-import.ts", "eslint(no-restricted-imports)")).toBe(2);
    });

    it("feature からテレメトリ SDK の import を禁止する", () => {
      expect(countIn("features/order/telemetry-sdk.ts", "eslint(no-restricted-imports)")).toBe(2);
    });

    it("自身の feature と API client の import を許可する", () => {
      expect(codesIn("features/order/own-feature.ts")).toStrictEqual([]);
    });

    it("hooks/ から画面、component、共有の component の import を禁止する", () => {
      expect(countIn("features/order/hooks/page-import.ts", "eslint(no-restricted-imports)")).toBe(
        3,
      );
    });

    // 禁止する書き方は、React 本体と部分 path、react-dom、react-i18next、TanStack の react-*、@frontend/ui、lucide-react、画面と component と Hook の alias と ./ の 15 個である。
    it("feature の直下の module から React と React の package、同じ feature の画面と component と Hook の import を禁止する", () => {
      expect(countIn("features/order/module-react.ts", "eslint(no-restricted-imports)")).toBe(15);
    });

    it("module のテストでは、React の import と補助の Hook の定義を許可する", () => {
      expect(codesIn("features/order/module-react.test.ts")).toStrictEqual([]);
    });

    it("form.ts は TanStack の react-* を使えるが、React 本体は禁止する", () => {
      expect(codesIn("features/order/form.ts")).toStrictEqual([]);
      expect(countIn("features/customer/form.ts", "eslint(no-restricted-imports)")).toBe(1);
    });

    // query は生成の Hook から読み、queries.ts は作らない（ADR-144）。queryOptions に渡した queryFn は、生成の関数ではないので no-query-fn-override の対象外である。
    it("queries.ts からも TanStack の react-* の import を禁止する", () => {
      expect(codesIn("features/order/queries.ts")).toStrictEqual(["eslint(no-restricted-imports)"]);
    });

    // 実物のアプリが 1 つの間は、apps/web の設定を複製した fixture のアプリで、規則が apps/* に効くことを確かめる。
    it("別のアプリでも、別の feature の import と、feature から route の import を禁止する", () => {
      expect(
        countIn(
          "features/order/cross-feature.ts",
          "feature-boundaries(no-cross-feature-import)",
          secondAppDirectory,
        ),
      ).toBe(3);
      expect(
        countIn(
          "features/order/route-import.ts",
          "eslint(no-restricted-imports)",
          secondAppDirectory,
        ),
      ).toBe(2);
    });
  });

  describe("route のファイル", () => {
    it("route から Base UI とテスト用部品の import を禁止する", () => {
      expect(countIn("routes/restricted.tsx", "eslint(no-restricted-imports)")).toBe(2);
    });

    it("route から feature の import を許可する", () => {
      expect(codesIn("routes/orders.tsx")).toStrictEqual([]);
    });
  });

  describe("共有層", () => {
    it("共有コードから feature、route、route tree の import を禁止する", () => {
      expect(countIn("lib/feature-import.ts", "eslint(no-restricted-imports)")).toBe(1);
      expect(countIn("components/route-import.tsx", "eslint(no-restricted-imports)")).toBe(2);
    });

    it("components から api-fetch と生成 API の endpoints、models、zod の import を禁止し、api-error、csrf、unauthorized-redirect を許可する", () => {
      expect(countIn("components/generated-api-import.ts", "eslint(no-restricted-imports)")).toBe(
        6,
      );
      expect(codesIn("components/api-entry-import.ts")).toStrictEqual([]);
    });

    it("lib から components の import を禁止する", () => {
      expect(countIn("lib/component-import.ts", "eslint(no-restricted-imports)")).toBe(1);
    });

    describe("配信の約束", () => {
      // CloudFront Function へ埋め込める純粋な TypeScript にする（ADR-148）。
      it("src では Vite の import、Node.js のグローバル、fetch を禁止し、純粋な関数は許可する", () => {
        expect(
          countIn("node-and-vite.ts", "eslint(no-restricted-imports)", deliveryDirectory),
        ).toBe(1);
        expect(
          countIn("node-and-vite.ts", "eslint(no-restricted-globals)", deliveryDirectory),
        ).toBe(3);
        expect(codesIn("pure.ts", deliveryDirectory)).toStrictEqual([]);
      });
    });

    describe("向きと循環", () => {
      // 領域は上から、components と api の段、i18n の段、lib の段に分かれ、同じ段と上の段を参照しない。
      describe("共有層の向き", () => {
        it.each([
          ["lib/api-import.ts", "lib must not depend on components, api, i18n, features, routes."],
          ["lib/i18n-import.ts", "lib must not depend on components, api, i18n, features, routes."],
          ["i18n/api-import.ts", "i18n must not depend on components, api, features, routes."],
          [
            "i18n/component-import.ts",
            "i18n must not depend on components, api, features, routes.",
          ],
          ["api/component-import.ts", "api must not depend on components, features, routes."],
          ["components/api-import.ts", "components must not depend on api, features, routes."],
        ])("%s の import を禁止する", (file, message) => {
          expect(messagesIn(file)).toStrictEqual([message]);
        });
      });

      describe("テストの層の向き", () => {
        it.each([
          [
            "lib/layer-import.test.ts",
            "lib must not depend on components, api, i18n, features, routes.",
          ],
          [
            "i18n/layer-import.test.ts",
            "i18n must not depend on components, api, features, routes.",
          ],
          ["api/layer-import.test.ts", "api must not depend on components, features, routes."],
          [
            "components/layer-import.test.ts",
            "components must not depend on api, features, routes.",
          ],
          ["features/order/route-import.test.ts", "Use getRouteApi instead of importing a route."],
        ])("%s の層の import を禁止する", (file, message) => {
          expect(messagesIn(file)).toStrictEqual([message]);
        });

        it.each(["lib", "i18n", "api", "components", "features/order"])(
          "%s のテストから msw と testing の import を許可する",
          (directory) => {
            expect(messagesIn(`${directory}/testing-import.test.ts`)).toStrictEqual([]);
          },
        );
      });

      it("lib から、api-error、csrf、unauthorized-redirect 以外の @frontend/api の import を禁止する", () => {
        expect(countIn("lib/frontend-api-import.ts", "eslint(no-restricted-imports)")).toBe(6);
      });

      it("lib から api-error、csrf、unauthorized-redirect の import を許可する", () => {
        expect(countIn("lib/api-entry-import.ts", "eslint(no-restricted-imports)")).toBe(0);
      });

      it.each(["lib/cycle-a.ts", "lib/cycle-b.ts", "lib/type-cycle-a.ts", "lib/type-cycle-b.ts"])(
        "%s の値の循環と型だけの循環を禁止する",
        (file) => {
          expect(countIn(file, "import(no-cycle)")).toBe(1);
        },
      );
    });

    it("共有コードから API client の import を許可する", () => {
      expect(codesIn("lib/clean.ts")).toStrictEqual([]);
    });

    it("テレメトリ SDK の import を lib/telemetry.ts だけに許可する", () => {
      expect(codesIn("lib/telemetry.ts")).toStrictEqual([]);
    });

    describe("通知の Toast", () => {
      it.each([
        "components/toast-import.ts",
        "features/order/hooks/use-order-notice.ts",
        "features/order/toast-import.test.ts",
      ])("%s から Toast の manager の import を禁止し、通知の関数を使うよう案内する", (file) => {
        expect(messagesIn(file)).toStrictEqual([
          expect.stringContaining("noticeCallbacks from @/lib/notice"),
        ]);
      });

      it("Toast の manager の import を lib/notice.ts と routes/__root.tsx に許可し、ほかの禁止は残す", () => {
        expect(messagesIn("lib/notice.ts")).toStrictEqual([
          expect.stringContaining("Call the telemetry SDK only through src/lib/telemetry.ts"),
        ]);
        expect(messagesIn("routes/__root.tsx")).toStrictEqual([
          expect.stringContaining("Call the generated use<Operation>()"),
        ]);
      });
    });

    // 相対パスで package の外へ出る import は pnpm の解決を通らないので、依存の宣言では止まらない。import/no-relative-parent-imports が止める。
    it("ui からアプリ、api から ui、アプリから別のアプリへの相対パスの import を禁止する", () => {
      expect(
        countIn("app-relative-import.ts", "import(no-relative-parent-imports)", uiDirectory),
      ).toBe(1);
      expect(
        countIn("ui-relative-import.ts", "import(no-relative-parent-imports)", apiDirectory),
      ).toBe(1);
      expect(
        countIn("web-relative-import.ts", "import(no-relative-parent-imports)", secondAppDirectory),
      ).toBe(1);
    });
  });

  describe("UI", () => {
    describe("Base UI の import", () => {
      it("@frontend/ui の外では Base UI を禁止する", () => {
        expect(countIn("features/order/base-ui.tsx", "eslint(no-restricted-imports)")).toBe(1);
      });

      it("@frontend/ui の中では Base UI を許可する", () => {
        expect(codesIn("primitive.tsx", uiDirectory)).toStrictEqual([]);
      });

      it("アプリの components/ui には、Base UI を許可する層の override が残っていない", () => {
        expect(countIn("components/ui/base-ui.tsx", "eslint(no-restricted-imports)")).toBe(1);
      });

      it("@frontend/ui のテストファイルでも Base UI を禁止する", () => {
        expect(
          codesIn("base-ui.test.ts", uiDirectory).filter(
            (code) => code === "eslint(no-restricted-imports)",
          ),
        ).toHaveLength(1);
      });

      it("@frontend/ui でもテスト用部品の import を禁止する", () => {
        expect(
          codesIn("msw-import.ts", uiDirectory).filter(
            (code) => code === "eslint(no-restricted-imports)",
          ),
        ).toHaveLength(2);
      });

      it("テストファイルでも Base UI を禁止する", () => {
        expect(countIn("features/order/base-ui.test.ts", "eslint(no-restricted-imports)")).toBe(1);
      });
    });

    describe("shadcn の部品", () => {
      it("@frontend/ui の部品に渡した className の、部品が持つ見た目の class を禁止し、配置の class を許可する", () => {
        expect(countIn("features/order/restyle.tsx", "shadcn(no-restyle)")).toBe(1);
      });
    });

    describe("Tailwind の class", () => {
      it("ルートから lint しても、アプリと ui のそれぞれの theme を解決する", () => {
        for (const messages of [
          canonicalMessagesOf("apps/web/src/features/order/theme-class.tsx"),
          canonicalMessagesOf("packages/ui/src/theme-class.tsx"),
        ]) {
          expect(messages).toHaveLength(1);
          expect(messages[0]).toContain('simplified to "bg-primary"');
        }
      });

      it("値から組み立てた class 名と、関数に渡した key で選んだ class 名を禁止する", () => {
        expect(
          countIn("features/order/dynamic-class.tsx", "tailwind-classes(no-dynamic-class-name)"),
        ).toBe(5);
      });

      it("完全な class 名を値と連結したものと、組み立てた key で選んだ class 名を許可する", () => {
        expect(codesIn("features/order/static-class.tsx")).toStrictEqual([]);
      });

      it("アプリでは、variant と負の値を含めて space-x-*、space-y-*、z-*、animate-pulse、サイドバーの開閉の状態の variant を禁止する", () => {
        expect(
          countIn(
            "features/order/restricted-class.tsx",
            "better-tailwindcss(no-restricted-classes)",
          ),
        ).toBe(9);
      });

      it("アプリの flex と gap、ほかの animate-*、size-*、group-hover と、@frontend/ui の z-*、animate-pulse、space-y-*、サイドバーの開閉の状態の variant を許可する", () => {
        expect(codesIn("features/order/stack-class.tsx")).toStrictEqual([]);
        expect(codesIn("restricted-class.tsx", uiDirectory)).toStrictEqual([]);
      });

      it("同じ値の h-* と w-* を size-* にまとめさせる", () => {
        expect(canonicalMessagesOf("apps/web/src/features/order/size-class.tsx")).toContain(
          'The classes: "h-10, w-10" can be simplified to "size-10".',
        );
      });
    });

    describe("アクセシビリティ", () => {
      it("中身が空の Link と Button を禁止する", () => {
        const file = "features/order/a11y-empty-link-button.tsx";
        expect(countIn(file, "jsx-a11y(anchor-has-content)")).toBe(1);
        expect(countIn(file, "jsx-a11y(control-has-associated-label)")).toBe(1);
      });

      it("中身のある Link の to を href として許可する", () => {
        expect(codesIn("features/order/a11y-link-with-content.tsx")).toStrictEqual([]);
      });

      it('<a href="#"> を禁止する', () => {
        expect(countIn("features/order/a11y-anchor-hash.tsx", "jsx-a11y(anchor-is-valid)")).toBe(1);
      });
    });

    describe("link と button の組み合わせ", () => {
      it("link の中の button と、Button の render に渡した link を禁止する", () => {
        expect(
          countIn("features/order/button-in-link.tsx", "ui-composition(no-button-in-link)"),
        ).toBe(6);
      });

      it("shadcn の部品がある素の要素を禁止し、見えない input は許可する", () => {
        expect(countIn("features/order/raw-elements.tsx", "ui-composition(no-raw-element)")).toBe(
          13,
        );
      });

      it("button の隣の link を許可する", () => {
        expect(codesIn("features/order/link-beside-button.tsx")).toStrictEqual([]);
      });
    });
  });

  describe("React の規則", () => {
    it("hooks/ の外の custom Hook の定義を禁止する", () => {
      expect(
        countIn("features/order/hook-in-component.tsx", "react-rules(no-hook-definition)"),
      ).toBe(1);
    });

    it("関数式と export default の関数宣言の custom Hook の定義を禁止する", () => {
      expect(
        countIn("features/order/hook-function-expression.tsx", "react-rules(no-hook-definition)"),
      ).toBe(1);
      expect(
        countIn("features/order/hook-default-export.tsx", "react-rules(no-hook-definition)"),
      ).toBe(1);
    });

    it("関数を返す呼び出しの結果と、use で始まらない名前を許可する", () => {
      expect(countIn("features/order/hook-from-call.ts", "react-rules(no-hook-definition)")).toBe(
        0,
      );
    });

    it("hooks/ の中の custom Hook の定義を許可する", () => {
      expect(codesIn("features/order/hooks/use-order-draft.ts")).toStrictEqual([]);
    });

    it("名前付き import、別名の import、member 参照、分割代入、再 export の Effect Hook を禁止する", () => {
      expect(countIn("features/order/effect.tsx", "react-rules(no-effect)")).toBe(6);
    });

    it("他の Hook と、useEffect プロパティを持つローカルのオブジェクトを許可する", () => {
      expect(codesIn("features/order/effect-clean.tsx")).toStrictEqual([]);
    });

    describe("手書きのメモ化", () => {
      it("名前付き import、別名の import、member 参照、分割代入、再 export の memo、useMemo、useCallback を禁止する", () => {
        expect(countIn("features/order/memoization.tsx", "react-rules(no-memoization)")).toBe(6);
      });

      it("packages/ui の shadcn の部品は許可する", () => {
        expect(codesIn("memoization.tsx", uiDirectory)).toStrictEqual([]);
      });
    });

    it("feature の Hook が useState の組、生成の Hook の結果、配列、primitive を返すのを、式を本体にしたアロー関数でも禁止する", () => {
      for (const hook of [
        "use-order-state",
        "use-order-query",
        "use-order-tuple",
        "use-order-count",
      ]) {
        expect(countIn(`features/order/hooks/${hook}.ts`, "react-rules(hook-returns-object)")).toBe(
          1,
        );
      }
    });

    it("feature の Hook の値のない return と、object literal を式の本体にしたアロー関数を許可する", () => {
      expect(codesIn("features/order/hooks/use-order-title.ts")).toStrictEqual([]);
      expect(codesIn("features/order/hooks/use-order-summary.ts")).toStrictEqual([]);
    });

    describe("component の props", () => {
      it("component の props を分割代入せずに 1 つの引数で受けるのを、アロー関数、as で包んだアロー関数、関数式で禁止する", () => {
        expect(
          countIn("features/order/props-parameter.tsx", "component-props(no-props-parameter)"),
        ).toBe(4);
      });

      it("分割代入した props と、keyword 型の引数と、小文字で始まる関数の引数を許可する", () => {
        expect(codesIn("features/order/props-destructured.tsx")).toStrictEqual([]);
        expect(codesIn("lib/props-free.ts")).toStrictEqual([]);
      });

      it("is、has、can、should で始まらない boolean の props を禁止する", () => {
        expect(
          countIn("features/order/boolean-props.tsx", "component-props(boolean-prop-name)"),
        ).toBe(3);
      });

      it("is、has、can、should で始まる boolean の props と、boolean 以外を含む union を許可する", () => {
        expect(codesIn("features/order/boolean-props-clean.tsx")).toStrictEqual([]);
      });

      it("shadcn から取り込む @frontend/ui の部品では、is などで始まらない boolean の props を許可する", () => {
        expect(codesIn("dialog-props.tsx", uiDirectory)).toStrictEqual([]);
      });

      it("同じファイルで宣言した interface と type を props の型に使うのを禁止する", () => {
        expect(countIn("features/order/props-type.tsx", "component-props(inline-props-type)")).toBe(
          2,
        );
      });

      it("引数に書いた型の literal と、import した型と、Omit などの型の関数を許可する", () => {
        expect(codesIn("features/order/props-type-clean.tsx")).toStrictEqual([]);
      });
    });
  });

  describe("ネットワークアクセス", () => {
    it("@frontend/api の外では fetch と XMLHttpRequest を禁止する", () => {
      expect(countIn("lib/network.ts", "eslint(no-restricted-globals)")).toBe(2);
      expect(countIn("lib/network.ts", "eslint(no-restricted-properties)")).toBe(2);
    });

    it("@frontend/api の中では fetch と XMLHttpRequest を許可する", () => {
      expect(codesIn("client.ts", apiDirectory)).toStrictEqual([]);
    });

    it("src/api と src/testing の外では、TanStack Query の取得の Hook と apiFetch の import を禁止する", () => {
      expect(
        countIn("features/order/hooks/use-raw-query.ts", "eslint(no-restricted-imports)"),
      ).toBe(8);
      expect(countIn("routes/raw-query.tsx", "eslint(no-restricted-imports)")).toBe(2);
      expect(countIn("lib/raw-query.ts", "eslint(no-restricted-imports)")).toBe(2);
      expect(countIn("i18n/raw-query.ts", "eslint(no-restricted-imports)")).toBe(1);
      expect(countIn("components/raw-query.ts", "eslint(no-restricted-imports)")).toBe(1);
    });

    it("src/api と src/testing では、TanStack Query の取得の Hook と apiFetch を許可する", () => {
      expect(codesIn("api/raw-query.ts")).toStrictEqual([]);
      expect(codesIn("testing/raw-query.ts")).toStrictEqual([]);
    });

    it("src/api の外では query client の cache を書き換える method を禁止し、読む method と Set の clear を許可する", () => {
      expect(countIn("features/order/cache-write.ts", "eslint(no-restricted-properties)")).toBe(8);
    });

    it("src/api では query client の cache を書き換える method を許可する", () => {
      expect(codesIn("api/cache-write.ts")).toStrictEqual([]);
    });

    it("配列で書いた queryKey を禁止し、生成の queryKey を許可する", () => {
      expect(
        countIn(
          "features/order/hooks/use-query-overrides.ts",
          "generated-api(no-handwritten-query-key)",
        ),
      ).toBe(2);
    });

    it("生成の Hook に渡した queryFn を禁止する", () => {
      expect(
        countIn(
          "features/order/hooks/use-query-overrides.ts",
          "generated-api(no-query-fn-override)",
        ),
      ).toBe(1);
    });

    it("生成の Hook の mutation の option の onSuccess、onError、onSettled を禁止し、retry と mutate に渡す callback を許可する", () => {
      expect(
        countIn(
          "features/order/hooks/use-mutation-callbacks.ts",
          "generated-api(no-mutation-callbacks-in-options)",
        ),
      ).toBe(3);
    });

    it("生成の Hook の mutate を第 2 引数なしで呼ぶのを禁止し、第 2 引数がある呼び出しと、mutateAsync と、生成ではない mutate を許可する", () => {
      expect(
        countIn(
          "features/order/hooks/use-mutation-notice.ts",
          "generated-api(require-mutation-notice)",
        ),
      ).toBe(4);
    });
  });

  describe("HTML sink の制限", () => {
    it("HTML を書き込む property と document.write、document.writeln を禁止する", () => {
      expect(countIn("lib/html-sink-properties.ts", "eslint(no-restricted-properties)")).toBe(10);
    });

    it("どの override でも DOMParser を禁止する", () => {
      expect(countIn("html-sink.ts", "eslint(no-restricted-globals)", apiDirectory)).toBe(1);
      expect(countIn("lib/html-sink.ts", "eslint(no-restricted-globals)")).toBe(1);
    });

    it("DataTransfer の getData による text/html の読み出しと、DataTransferItem の getAsString を禁止する", () => {
      expect(countIn("lib/data-transfer-html.ts", "local-security(no-data-transfer-html)")).toBe(9);
      expect(countIn("lib/data-transfer-html.ts", "eslint(no-restricted-properties)")).toBe(2);
    });

    // fixture の 1 行目から 9 行目は、files、getAsFile、text/plain の読み出しと、text/html の書き込みと有無の確認である。
    it.each(["local-security(no-data-transfer-html)", "eslint(no-restricted-properties)"])(
      "DataTransfer の files と text/plain の読み出しを %s が報告しない",
      (code) => {
        expect(
          linesIn("lib/data-transfer-html.ts", code).filter((line) => line <= 9),
        ).toStrictEqual([]);
      },
    );
  });

  describe("テストコード", () => {
    it("日本語を含まない it、test、describe の title を禁止し、1 語のコードの名前の describe は許可する", () => {
      expect(countIn("features/order/test-title.test.ts", "vitest(valid-title)")).toBe(5);
    });

    // vite.config.ts の vitest/* を off にする行が増えても、テストを弱める 5 つの規則は外れないことを確かめる。
    // .ts と .tsx、アプリと package の両方に fixture を置き、拡張子や package で絞った override による除外も捉える。
    it.each([
      "no-focused-tests",
      "no-disabled-tests",
      "expect-expect",
      "no-conditional-expect",
      "valid-expect",
    ])("テストを弱める記述を vitest(%s) が 1 件ずつ報告する", (rule) => {
      const code = `vitest(${rule})`;
      expect(countIn("features/order/weak-tests.test.ts", code)).toBe(1);
      expect(countIn("weak-tests.test.tsx", code, uiDirectory)).toBe(1);
    });

    it("production source から msw と msw/node を含むテスト用部品の import を禁止する", () => {
      // @frontend/api/mocks は、テスト用部品の制限と @frontend/api の入口の制限の両方が報告する。
      expect(countIn("components/msw-import.ts", "eslint(no-restricted-imports)")).toBe(6);
    });

    it("src/testing とテストファイルではテスト用部品を許可する", () => {
      expect(codesIn("testing/server.ts")).toStrictEqual([]);
      expect(codesIn("testing/render.ts")).toStrictEqual([]);
      expect(codesIn("features/order/order.test.ts")).toStrictEqual([]);
    });

    it("vi.mock と vi.doMock による module の mock を禁止する", () => {
      expect(
        countIn("features/order/module-mock.test.ts", "vitest(no-restricted-vi-methods)"),
      ).toBe(2);
    });

    it("fixed timeout を指定した vi.waitFor と vi.waitUntil を禁止する", () => {
      expect(
        countIn("features/order/fixed-timeout-wait.test.ts", "vitest(no-restricted-vi-methods)"),
      ).toBe(2);
    });

    it("expect.poll と Testing Library の waitFor を許可する", () => {
      expect(codesIn("features/order/configured-timeout-wait.test.ts")).toStrictEqual([]);
    });

    it("vi.stubGlobal と vi.spyOn による global の差し替えを許可する", () => {
      expect(codesIn("features/order/global-stub.test.ts")).toStrictEqual([]);
    });

    describe("import の数", () => {
      it("production code では 10 個を超える import を禁止する", () => {
        expect(countIn("features/order/many-imports.ts", "import(max-dependencies)")).toBe(1);
      });

      it("テストファイルでは 10 個を超える import を許可する", () => {
        expect(codesIn("features/order/many-imports.test.ts")).toStrictEqual([]);
      });
    });

    describe("テストの書き方", () => {
      it("「こと」で終わる it と test の title を禁止し、途中の「こと」を許可する", () => {
        expect(countIn("features/order/title-koto.test.ts", "vitest(valid-title)")).toBe(2);
      });

      it("data-testid の属性と、*ByTestId の query を禁止する", () => {
        expect(countIn("features/order/test-id.test.tsx", "test-queries(no-test-id)")).toBe(3);
      });

      it("soft、not、resolves、rejects の付いた形を含めて snapshot の matcher を禁止する", () => {
        expect(countIn("features/order/snapshot.test.ts", "vitest(no-restricted-matchers)")).toBe(
          12,
        );
      });
    });
  });

  // docs/frontend/lint-config.md の「Lintを通る書き方」の規則。
  describe("書き方", () => {
    describe("void", () => {
      it("文としての void を許可する", () => {
        expect(codesIn("features/order/refresh-button.tsx")).toStrictEqual([]);
      });

      it("式の中の void を禁止する", () => {
        expect(countIn("lib/void-expression.ts", "eslint(no-void)")).toBe(1);
      });
    });

    it("/// <reference types> を禁止する", () => {
      expect(countIn("lib/types-reference.ts", "typescript(triple-slash-reference)")).toBe(1);
    });

    describe("export の形", () => {
      it("default export を禁止する", () => {
        expect(countIn("lib/default-export.ts", "import(no-default-export)")).toBe(1);
      });

      it("default export を読む道具の *.config.ts では default export を許可する", () => {
        expect(codesIn("lib/sample.config.ts")).toStrictEqual([]);
      });
    });

    describe("loop", () => {
      it("1 回しか回らない loop を禁止し、条件付きで抜ける loop を許可する", () => {
        expect(countIn("lib/unreachable-loop.ts", "eslint(no-unreachable-loop)")).toBe(1);
      });
    });

    describe("lint を止めるコメント", () => {
      it("同じ行に -- <理由> のない disable のコメントを禁止し、直し方を示す", () => {
        expect(
          countIn("lib/disable-without-reason.ts", "disable-reason(require-disable-reason)"),
        ).toBe(3);
        expect(
          diagnostics.find(
            (diagnostic) => diagnostic.code === "disable-reason(require-disable-reason)",
          )?.message,
        ).toContain("-- <reason>");
      });

      it("理由のある disable のコメントを許可する", () => {
        expect(codesIn("lib/disable-with-reason.ts")).toStrictEqual([]);
      });
    });

    describe("undefined", () => {
      it("undefined との比較を許可する", () => {
        expect(codesIn("lib/is-missing.ts")).toStrictEqual([]);
      });
    });

    describe("関数の定義", () => {
      it("関数宣言を禁止する", () => {
        expect(countIn("lib/function-declaration.ts", "eslint(func-style)")).toBe(1);
      });

      it("変数に代入した関数式と export default の関数宣言を禁止する", () => {
        expect(countIn("lib/arrow-function.ts", "function-style(arrow-only)")).toBe(1);
        expect(
          countIn("features/order/hook-default-export.tsx", "function-style(arrow-only)"),
        ).toBe(1);
      });

      it("component の関数式を禁止する", () => {
        expect(
          countIn(
            "features/order/component-function-expression.tsx",
            "react(function-component-definition)",
          ),
        ).toBe(1);
      });

      it("戻り値の型がない arrow function と関数式を禁止する", () => {
        expect(countIn("lib/arrow-function.ts", "typescript(explicit-function-return-type)")).toBe(
          2,
        );
      });

      it("型注釈を付けた arrow function と、callback の arrow function を許可する", () => {
        expect(codesIn("lib/typed-arrow-function.ts")).toStrictEqual([]);
      });

      it("feature の schemas.ts だけ、戻り値の型がない arrow function を許可する", () => {
        expect(codesIn("features/order/schemas.ts")).toStrictEqual([]);
        expect(codesIn("features/order/hooks/use-order-form.ts")).toStrictEqual([
          "typescript(explicit-function-return-type)",
        ]);
      });
    });
  });

  describe("ファイル名", () => {
    it("PascalCase のファイル名を禁止する", () => {
      expect(countIn("features/order/OrderSummary.tsx", "unicorn(filename-case)")).toBe(1);
    });

    it("kebab-case のファイル名を許可する", () => {
      expect(codesIn("features/order/order-summary.tsx")).toStrictEqual([]);
    });
  });
});

// 配信物に入るファイルは、名前が *.config.ts でも Node の module を使えない。src/testing の補助は Storybook がブラウザで読む。
describe("fixture に適用した、Node の module と null の lint 設定", () => {
  it("production source と src/testing の補助では、Node の module の import と null を禁止する", () => {
    for (const file of ["features/order/node-and-null.ts", "testing/contract.ts"]) {
      expect(codesIn(file).toSorted()).toStrictEqual([
        "import(no-nodejs-modules)",
        "unicorn(no-null)",
      ]);
    }
    expect(countIn("lib/node-import.config.ts", "import(no-nodejs-modules)")).toBe(1);
  });

  it("テストファイルでは、Node の module の import と null を許可する", () => {
    expect(codesIn("features/order/node-and-null.test.ts")).toStrictEqual([]);
  });
});

describe("fixture に適用した Storybook の lint 設定", () => {
  it("story の meta に component と satisfies Meta を求め、title と小文字の story 名を禁止する", () => {
    expect(codesIn("bad-meta.stories.tsx", uiDirectory).toSorted()).toStrictEqual([
      "storybook(csf-component)",
      "storybook(meta-satisfies-type)",
      "storybook(no-title-property-in-meta)",
      "storybook(prefer-pascal-case)",
    ]);
  });

  it("story の default export と、文言の直書きを許可する", () => {
    expect(codesIn("good-meta.stories.tsx", uiDirectory)).toStrictEqual([]);
  });
});

/** @param {string} file アプリの e2e からの相対パス */
const e2eCodes = (file) => codesIn(file, appDirectory, "e2e");

describe("fixture に適用したテストの準備と E2E の lint 設定", () => {
  it("テストファイルで hook と、ファイルの直下の処理を禁止する", () => {
    const codes = codesIn("features/order/hooks-in-test.test.ts");
    expect(codes.filter((code) => code === "vitest(no-hooks)")).toHaveLength(2);
    expect(codes.filter((code) => code === "vitest(require-hook)")).toHaveLength(1);
  });

  it("src/testing の補助での hook を禁止し、each-test.ts の hook を許可する", () => {
    expect(codesIn("testing/hooks-in-helper.ts").toSorted()).toStrictEqual([
      "vitest(no-hooks)",
      "vitest(require-top-level-describe)",
    ]);
    expect(codesIn("testing/each-test.ts")).toStrictEqual([]);
  });

  it("spec で test id、CSS の locator、固定時間の待ちを禁止する", () => {
    expect(e2eCodes("specs/locator.spec.ts").toSorted()).toStrictEqual([
      "playwright(no-raw-locators)",
      "playwright(no-wait-for-timeout)",
      "test-queries(no-test-id)",
    ]);
  });

  it("ページオブジェクトから expect と fixtures の import を禁止する", () => {
    expect(e2eCodes("page-objects/order-page.ts")).toStrictEqual([
      "eslint(no-restricted-imports)",
      "eslint(no-restricted-imports)",
    ]);
  });

  it("ページオブジェクトから support/ の補助を import することを禁止し、states だけを許可する", () => {
    expect(e2eCodes("page-objects/screens-page.ts")).toStrictEqual([
      "eslint(no-restricted-imports)",
    ]);
    expect(e2eCodes("page-objects/status-page.ts")).toStrictEqual([]);
  });

  it("spec でページオブジェクトを値として import することを禁止し、型としての import を許可する", () => {
    expect(e2eCodes("specs/page-import.spec.ts")).toStrictEqual(["e2e(no-page-object-import)"]);
  });

  it("spec で @playwright/test の test の import と、その再 export を禁止する", () => {
    expect(e2eCodes("specs/shared-test.spec.ts")).toStrictEqual(["e2e(use-shared-test)"]);
    expect(e2eCodes("support/shared-test-reexport.ts")).toStrictEqual(["e2e(use-shared-test)"]);
  });

  it("each-test.ts と fixtures.ts では、@playwright/test の test の import と再 export を許可する", () => {
    expect(e2eCodes("support/each-test.ts")).toStrictEqual([]);
    expect(e2eCodes("support/fixtures.ts")).toStrictEqual([]);
  });

  it("role と名前で探し web-first assertion で待つ spec を許可する", () => {
    expect(e2eCodes("specs/ok.spec.ts")).toStrictEqual([]);
  });
});
