import { Route } from "@/routes/orders";
import { it } from "vite-plus/test";

it("feature のテストでも route を import できない", () => {
  Route.id.toString();
});
