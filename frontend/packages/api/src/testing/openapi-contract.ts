import { readFileSync } from "node:fs";

/** コミット済みの OpenAPI 契約（Orval の生成の元）の本文。 */
export const readOpenApiContract = (): string =>
  readFileSync(new URL("../../../../../openapi/openapi.yaml", import.meta.url), "utf8");
