import type { Meta } from "@storybook/react-vite";

import {
  memberHandlers,
  orderDetailHandlers,
  orderListHandlers,
  productHandlers,
  tenantHandlers,
} from "./fixtures";
import { routeStory } from "./route-story";

const meta = { title: "screens" } satisfies Meta;
export default meta;

export const Home = routeStory("/", tenantHandlers);
export const OrderList = routeStory("/orders", [...tenantHandlers, ...orderListHandlers]);
export const OrderNew = routeStory("/orders/new", [...tenantHandlers, ...productHandlers]);
export const OrderDetail = routeStory("/orders/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", [
  ...tenantHandlers,
  ...orderDetailHandlers(),
]);
export const Members = routeStory("/members", [...tenantHandlers, ...memberHandlers]);
