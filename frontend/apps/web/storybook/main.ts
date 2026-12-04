import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  framework: "@storybook/react-vite",
  stories: [
    "./*.stories.tsx",
    "../src/**/*.stories.tsx",
    "../../../packages/ui/src/**/*.stories.tsx",
  ],
  // MSW の Service Worker。画面の story が backend の代わりに応える。
  staticDirs: ["./public"],
  core: { disableTelemetry: true },
  // apps/web/vite.config.ts は本番の build で source map を build/frontend-sourcemaps へ移し、先に中身を消す。
  // Storybook の build が、配信物の source map を消して置き換えないよう、この plugin を外す。
  viteFinal: (viteConfig) => ({
    ...viteConfig,
    plugins: (viteConfig.plugins ?? []).filter(
      (plugin) =>
        !(
          typeof plugin === "object" &&
          plugin !== null &&
          "name" in plugin &&
          plugin.name === "hidden-sourcemaps-outside-bundle"
        ),
    ),
  }),
};

export default config;
