import { readFileSync } from "node:fs";

export const readVersion = (): string => readFileSync("version.txt", "utf8");

export const missing = (): string | null => null;
