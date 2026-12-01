import { apiFetch } from "@frontend/api/api-fetch";
import { findOrderById } from "@frontend/api/endpoints/ordering/ordering";
import { createIdempotencyKey } from "@frontend/api/idempotency-key";
import { loginReturnTo } from "@frontend/api/login-return-to";
import type { Order } from "@frontend/api/models";
import { orderSchema } from "@frontend/api/zod/ordering/ordering.zod";

export const generatedApi = { apiFetch, createIdempotencyKey, findOrderById, loginReturnTo, orderSchema };
export type GeneratedOrder = Order;
