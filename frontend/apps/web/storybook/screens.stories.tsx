import type { Meta } from "@storybook/react-vite";

import {
  memberHandlers,
  orderDetailHandlers,
  orderId,
  orderListHandlers,
  productHandlers,
} from "./fixtures";
import { RouteScreen } from "./route-screen";
import { routeStory } from "./route-story";

const meta = {
  component: RouteScreen,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof RouteScreen>;
export default meta;

export const Home = routeStory("/", []);
export const OrderList = routeStory("/orders", orderListHandlers);
export const OrderNew = routeStory("/orders/new", productHandlers);
export const OrderDetail = routeStory(`/orders/${orderId}`, orderDetailHandlers);
export const Members = routeStory("/members", memberHandlers);
