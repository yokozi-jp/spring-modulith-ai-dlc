import { toast } from "@frontend/ui/toast";
import { expect, it } from "vite-plus/test";

it("Toast の manager を import できない", () => {
  expect(toast).toBeDefined();
});
