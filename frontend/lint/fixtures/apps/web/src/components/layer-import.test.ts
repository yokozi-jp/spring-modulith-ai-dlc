import { createQueryClient } from "@/api/query-client";
import { it } from "vite-plus/test";

it("component のテストでも api を import できない", () => {
  createQueryClient.toString();
});
