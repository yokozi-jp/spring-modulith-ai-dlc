import { apiFetch } from "@frontend/api/api-fetch";
import { useQuery } from "@tanstack/react-query";

export const rawQuery = { apiFetch, useQuery };

export const itemsQuery = { queryKey: ["/api/items"] };
