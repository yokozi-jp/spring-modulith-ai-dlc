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
};

export default config;
