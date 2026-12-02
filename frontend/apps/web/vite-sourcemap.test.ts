import { resolveConfig } from "vite-plus";
import { describe, expect, it } from "vite-plus/test";

// 配信物から source map を除く処理の検査は task fe-sourcemap-check が実際の build で行う。ここは build の mode ごとの設定だけを確かめる。
describe("source map の生成（build-and-delivery.md）", () => {
  it("本番の build だけ hidden で生成し、配信物から除く plugin を足す", async () => {
    const config = await resolveConfig({}, "build", "production");

    expect(config.build.sourcemap).toBe("hidden");
    expect(config.plugins.map((plugin) => plugin.name)).toContain("move-sourcemaps-out-of-bundle");
  });

  it.each(["test", "development"])("%s mode の build は source map を作らない", async (mode) => {
    const config = await resolveConfig({}, "build", mode);

    expect(config.build.sourcemap).toBeFalsy();
    expect(config.plugins.map((plugin) => plugin.name)).not.toContain(
      "move-sourcemaps-out-of-bundle",
    );
  });
});
