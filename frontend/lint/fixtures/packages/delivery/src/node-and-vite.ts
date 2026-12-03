import { loadEnv } from "vite-plus";

export const readEnvironment = (): unknown => [loadEnv, process.env, Buffer.from("x")];

export const load = (): Promise<Response> => fetch("/");
