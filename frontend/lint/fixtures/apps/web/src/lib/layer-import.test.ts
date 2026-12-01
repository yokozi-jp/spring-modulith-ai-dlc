import { AppShell } from "@/components/app-shell";
import { it } from "vite-plus/test";

it("lib のテストでも component を import できない", () => {
  AppShell.toString();
});
