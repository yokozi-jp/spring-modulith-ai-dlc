import { HttpResponse } from "msw";
import type { JsonBodyType } from "msw";

/** backend と同じ application/problem+json の失敗の応答。 */
export const problemResponse = (
  status: number,
  title: string,
  extra: Record<string, unknown> = {},
): HttpResponse<JsonBodyType> =>
  HttpResponse.json(
    { type: "about:blank", title, status, ...extra },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
