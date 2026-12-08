import { apiFetch } from "@frontend/api/api-fetch";
import { listTenantMembers } from "@frontend/api/endpoints/tenancy/tenancy";
import { createIdempotencyKey } from "@frontend/api/idempotency-key";
import { loginReturnTo } from "@frontend/api/login-return-to";
import type { TenantMembersDetailsResponse as Order } from "@frontend/api/models";
import { ListTenantMembersResponse as orderSchema } from "@frontend/api/zod/tenancy/tenancy.zod";

export const generatedApi = { apiFetch, createIdempotencyKey, listTenantMembers, loginReturnTo, orderSchema };
export type GeneratedOrder = Order;
