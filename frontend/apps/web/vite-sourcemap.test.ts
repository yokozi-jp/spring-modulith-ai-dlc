import { resolveConfig } from "vite-plus";
import { describe, expect, it } from "vite-plus/test";

// 配信物から source map を除く処理の検査は task fe-sourcemap-check が実際の build で行う。ここは build の mode ごとの設定だけを確かめる。
describe("source map の生成（build-and-delivery.md）", () => {
  it("本番の build は hidden で生成する", async () => {
    const config = await resolveConfig({}, "build", "production");

    expect(config.build.sourcemap).toBe("hidden");
  });

  it.each(["test", "development"])("%s mode の build は source map を作らない", async (mode) => {
    const config = await resolveConfig({}, "build", mode);

    expect(config.build.sourcemap).toBeFalsy();
  });

  it("開発サーバーは source map の設定を変えない", async () => {
    const config = await resolveConfig({}, "serve", "production");

    expect(config.build.sourcemap).toBeFalsy();
  });
});
