import { screen } from "@testing-library/react";
import { expect } from "vite-plus/test";

/** アプリシェルの外の枠（header、footer）が出ていて、サイドバーとパンくずの navigation が出ていないことを確かめる。 */
export const expectStandaloneFrame = (): void => {
  expect(screen.getByRole("banner")).toBeTruthy();
  expect(screen.getByRole("contentinfo")).toBeTruthy();
  expect(screen.queryByRole("navigation")).toBeNull();
};
