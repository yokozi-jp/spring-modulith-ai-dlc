import type { Preview } from "@storybook/react-vite";
import { I18nextProvider } from "react-i18next";

import { i18n } from "@/i18n";

import "@/style.css";

import { worker } from "./worker";

const preview: Preview = {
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
