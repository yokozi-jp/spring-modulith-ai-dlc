import type { Meta } from "@storybook/react-vite";

import { memberHandlers } from "./fixtures";
import { RouteScreen } from "./route-screen";
import { routeStory } from "./route-story";

const meta = {
  component: RouteScreen,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof RouteScreen>;
export default meta;

export const Home = routeStory("/", []);
export const Members = routeStory("/members", memberHandlers);
