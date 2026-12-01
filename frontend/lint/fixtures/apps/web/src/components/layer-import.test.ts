import { createQueryClient } from "@/api/query-client";
import { render } from "@/testing/render";
import { it } from "vite-plus/test";

it("component のテストでも api を import できない", () => {
  render(createQueryClient);
});
