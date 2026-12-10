import { screen, within } from "@testing-library/react";
import { expect } from "vite-plus/test";

import en from "@/i18n/locales/en.json";
import ja from "@/i18n/locales/ja.json";

const catalogs = { ja, en };

/** アプリシェルの外の枠が、アプリ名と配色の切替の header と著作権表示の footer を出し、サイドバーとパンくずの navigation を出さないことを確かめる。 */
export const expectStandaloneFrame = (locale: "ja" | "en" = "ja"): void => {
  const catalog = catalogs[locale];

  const banner = within(screen.getByRole("banner"));
  expect(banner.getByText(catalog.title)).toBeDefined();
  expect(banner.getByRole("button", { name: catalog.theme.toDark })).toBeDefined();
  expect(within(screen.getByRole("contentinfo")).getByText(catalog.copyright)).toBeDefined();
  expect(screen.queryByRole("navigation")).toBeNull();
};
