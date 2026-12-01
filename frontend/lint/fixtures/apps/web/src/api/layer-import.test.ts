import { AppShell } from "@/components/app-shell";
import { it } from "vite-plus/test";

it("api のテストでも component を import できない", () => {
  AppShell.toString();
});
