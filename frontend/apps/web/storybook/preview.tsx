import type { Preview } from "@storybook/react-vite";
import { I18nextProvider } from "react-i18next";

import { i18n } from "@/i18n";
import { defaultLocale, supportedLocales } from "@/i18n/resolve-locale";
import { initTheme } from "@/lib/theme";

import "@/style.css";

import { worker } from "./worker";

// main.tsx と同じく、配色の class を <html> に付ける。付けないと、OS がダークのときに dark: の variant が効かない。
initTheme();

const localeTitles: Record<(typeof supportedLocales)[number], string> = {
  ja: "日本語",
  en: "English",
};

const preview: Preview = {
  // 言語はブラウザの設定ではなく、ツールバーで選ぶ。
  globalTypes: {
    locale: {
      description: "表示する言語",
      toolbar: {
        title: "言語",
        icon: "globe",
        items: supportedLocales.map((value) => ({ value, title: localeTitles[value] })),
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { locale: defaultLocale },
  loaders: [
    async ({ globals: { locale } }) => {
      await i18n.changeLanguage(
        supportedLocales.find((supported) => supported === locale) ?? defaultLocale,
      );
    },
  ],
  beforeAll: async () => {
    // story が使わない API は、実際の通信に抜けず失敗として見えるようにする。
    await worker.start({ onUnhandledRequest: "error", quiet: true });
  },
  decorators: [
    (Story) => (
      <I18nextProvider i18n={i18n}>
        <Story />
      </I18nextProvider>
    ),
  ],
};

export default preview;
