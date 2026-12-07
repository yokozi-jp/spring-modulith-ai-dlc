import { readFileSync } from "node:fs";

export const readContract = (): string => readFileSync("openapi.yaml", "utf8");

export const emptyStorage = { getItem: (): string | null => null };
