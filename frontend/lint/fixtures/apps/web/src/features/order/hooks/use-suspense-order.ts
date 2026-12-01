import { useListOrdersSuspense } from "@frontend/api/endpoints/ordering/ordering";
import { useSuspenseQuery } from "@tanstack/react-query";

export const readers = { useListOrdersSuspense, useSuspenseQuery };
