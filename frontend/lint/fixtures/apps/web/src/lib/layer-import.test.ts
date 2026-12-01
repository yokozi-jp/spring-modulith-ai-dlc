import { render } from "@/testing/render";
import { AppShell } from "@/components/app-shell";
import { it } from "vite-plus/test";

it("lib のテストでも component を import できない", () => {
  render(AppShell);
});
