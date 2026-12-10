import { setupWorker } from "msw/browser";

import { defaultHandlers } from "@/testing/default-handlers";

/**
 * 画面の story が backend の代わりに使う Service Worker。preview.tsx が起動する。
 */
export const worker = setupWorker(...defaultHandlers);
