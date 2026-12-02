import { http } from "msw";

import { render } from "@/testing/render";
import { it } from "vite-plus/test";

it("テスト用部品を import できる", () => {
  render(http);
});
