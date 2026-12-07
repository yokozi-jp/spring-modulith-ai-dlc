import { z as zod } from "zod";

export const orderFormSchema = (max: number) => zod.object({ count: zod.number().max(max) });
