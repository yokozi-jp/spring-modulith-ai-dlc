/* @vitest-environment jsdom */
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { server } from "@/testing/msw";

import { initTelemetry, reportCaughtError, resetTelemetrySession } from "./telemetry";

// 本物の Faro SDK を通し、/collect が受け取る本文を確かめる。SDK を差し替える検査は telemetry.test.ts にある。
// __TELEMETRY_*__ は vite.config.ts の define が置き換える値で、Vitest では globalThis に置かれる。
const app = { name: "web", namespace: "demo", version: "1.0.0", environment: "test" };

const session = z.object({ id: z.string() });
const exception = z.object({ value: z.string() });
const collected = z.object({
  meta: z.object({ app: z.unknown(), session }),
  exceptions: z.array(exception).default([]),
});
type Collected = z.infer<typeof collected>;

interface Sent {
  credentials: RequestCredentials;
  raw: string;
  body: Collected;
}

// 有効のビルドと同じ値で初期化し、/collect が受け取った要求を返す配列に積む。
const startTelemetry = (): Sent[] => {
  vi.stubGlobal("__TELEMETRY_ENABLED__", true);
  vi.stubGlobal("__TELEMETRY_APP__", app);
  const sent: Sent[] = [];
  server.use(
    http.post("*/collect", async ({ request }) => {
      const raw = await request.text();
      sent.push({ credentials: request.credentials, raw, body: collected.parse(JSON.parse(raw)) });
      return new HttpResponse(null, { status: 202 });
    }),
  );
  initTelemetry();
  return sent;
};

// 例外を 1 つ捕まえたことにし、/collect がその例外を受け取るまで待つ。
const report = async (sent: Sent[], message: string): Promise<Collected> => {
  reportCaughtError(new Error(message));
  const find = (): Sent | undefined =>
    sent.find(({ body }) => body.exceptions.some(({ value }) => value === message));
  await expect.poll(find).toBeDefined();
  const found = find();
  if (found === undefined) {
    throw new Error(`${message} が /collect に届いていません`);
  }
  return found.body;
};

describe("initTelemetry", () => {
  it("有効のビルドでは、捕まえた例外を Cookie とソースのパスを付けずに /collect へ送り、ログアウトの前後で session ID を変える", async () => {
    const sent = startTelemetry();

    const before = await report(sent, "before logout");
    await resetTelemetrySession();
    const after = await report(sent, "after logout");

    expect(before.meta.app).toStrictEqual(app);
    expect(after.meta.session.id).not.toBe(before.meta.session.id);
    expect(sent.map(({ credentials }) => credentials)).toStrictEqual(sent.map(() => "omit"));
    expect(sent.map(({ raw }) => raw).join("\n")).not.toContain(import.meta.filename);
  });
});
