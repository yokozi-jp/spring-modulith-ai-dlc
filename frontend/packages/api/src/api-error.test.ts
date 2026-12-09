import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

const api = await import("./api-error");

const csrfTokenInvalidType = "/problems/csrf-token-invalid";
const tenantNotSelectedType = "/problems/tenant-not-selected";
const csrfProblem = { type: csrfTokenInvalidType, title: "Invalid", status: 403 };
const permissionProblem = { type: "about:blank", title: "Forbidden", status: 403 };
const tenantProblem = { type: tenantNotSelectedType, title: "No tenant selected", status: 403 };
const tenantMismatchType = "/problems/tenant-mismatch";
const mismatchProblem = { type: tenantMismatchType, title: "Tenant switched", status: 403 };
const inProgressType = "/problems/idempotency-key-in-progress";
const inProgressProblem = { type: inProgressType, title: "In progress", status: 409 };
const versionConflictProblem = {
  type: "/problems/version-conflict",
  title: "Updated by another request",
  status: 409,
};

describe("api-error", () => {
  describe("isTenantNotSelected", () => {
    it("テナントを選ぶ前の type の 403 を、テナントを選ぶ前の拒否とみなす", () => {
      expect(api.isTenantNotSelected(new api.ApiProblemError(403, tenantProblem))).toBe(true);
    });

    it.each([
      ["権限不足の 403", () => new api.ApiProblemError(403, permissionProblem)],
      ["CSRF の 403", () => new api.ApiProblemError(403, csrfProblem)],
      ["problem のない 403", () => new api.ApiProblemError(403, undefined)],
      ["同じ type の 400", () => new api.ApiProblemError(400, { ...tenantProblem, status: 400 })],
      ["通信の失敗", () => new Error("network")],
    ])("%s は、テナントを選ぶ前の拒否とみなさない", (_name, error) => {
      expect(api.isTenantNotSelected(error())).toBeFalsy();
    });

    it("判定に使う type は、コミット済みの OpenAPI 契約にある", () => {
      const contract = readFileSync(
        new URL("../../../../openapi/openapi.yaml", import.meta.url),
        "utf8",
      );

      expect(contract).toContain(tenantNotSelectedType);
      expect(contract).toContain(tenantMismatchType);
      expect(contract).toContain(inProgressType);
    });
  });

  describe("isTenantMismatch", () => {
    it("画面のテナントと選択中のテナントが違う type の 403 を、不一致とみなす", () => {
      expect(api.isTenantMismatch(new api.ApiProblemError(403, mismatchProblem))).toBe(true);
    });

    it.each([
      ["テナントを選ぶ前の 403", () => new api.ApiProblemError(403, tenantProblem)],
      ["権限不足の 403", () => new api.ApiProblemError(403, permissionProblem)],
      ["problem のない 403", () => new api.ApiProblemError(403, undefined)],
      ["同じ type の 409", () => new api.ApiProblemError(409, { ...mismatchProblem, status: 409 })],
    ])("%s は、不一致とみなさない", (_name, error) => {
      expect(api.isTenantMismatch(error())).toBeFalsy();
    });
  });

  describe("Idempotency-Key を送らない操作", () => {
    it("コミット済みの OpenAPI 契約では selectTenant だけである。足すときは、生成 Hook の mutation に retry: false を渡す", () => {
      const contract = readFileSync(
        new URL("../../../../openapi/openapi.yaml", import.meta.url),
        "utf8",
      );

      // springdoc が operation の key を辞書順に書くので、x-idempotency-key の直前の operationId がその operation である。
      const exempt = [...contract.matchAll(/x-idempotency-key: none/gu)].map(
        ({ index }) =>
          [...contract.slice(0, index).matchAll(/operationId: (?<id>\w+)/gu)].at(-1)?.groups?.id,
      );

      expect(exempt).toStrictEqual(["selectTenant"]);
    });
  });

  describe("retryUnlessClientError", () => {
    it("408 と 429 以外の 4xx の ApiProblemError は再試行しない", () => {
      expect(api.retryUnlessClientError(0, new api.ApiProblemError(400, undefined))).toBeFalsy();
      expect(api.retryUnlessClientError(0, new api.ApiProblemError(499, undefined))).toBeFalsy();
    });

    it.each([408, 429])("%i の ApiProblemError は 3 回まで再試行する", (status) => {
      const error = new api.ApiProblemError(status, undefined);

      expect(api.retryUnlessClientError(2, error)).toBe(true);
      expect(api.retryUnlessClientError(3, error)).toBeFalsy();
    });

    it("5xx と通信の失敗は 3 回まで再試行する", () => {
      const serverError = new api.ApiProblemError(500, undefined);
      const networkError = new TypeError("Failed to fetch");

      expect(api.retryUnlessClientError(2, serverError)).toBe(true);
      expect(api.retryUnlessClientError(3, serverError)).toBeFalsy();
      expect(api.retryUnlessClientError(2, networkError)).toBe(true);
      expect(api.retryUnlessClientError(3, networkError)).toBeFalsy();
    });
  });

  describe("retryIdempotentMutation", () => {
    it.each([
      ["通信の失敗", () => new TypeError("Failed to fetch")],
      ["5xx", () => new api.ApiProblemError(503, undefined)],
      ["408", () => new api.ApiProblemError(408, undefined)],
      ["429", () => new api.ApiProblemError(429, undefined)],
      ["処理中の 409", () => new api.ApiProblemError(409, inProgressProblem)],
    ])("%s は 3 回まで再試行する", (_name, error) => {
      expect(api.retryIdempotentMutation(2, error())).toBe(true);
      expect(api.retryIdempotentMutation(3, error())).toBeFalsy();
    });

    it.each([
      ["版の競合の 409", () => new api.ApiProblemError(409, versionConflictProblem)],
      ["problem のない 409", () => new api.ApiProblemError(409, undefined)],
      ["422", () => new api.ApiProblemError(422, undefined)],
      ["400", () => new api.ApiProblemError(400, undefined)],
      ["本文を読めない失敗", () => new SyntaxError("Unexpected token")],
    ])("%s は再試行しない", (_name, error) => {
      expect(api.retryIdempotentMutation(0, error())).toBeFalsy();
    });
  });

  describe("isIdempotencyKeyInProgress", () => {
    it("処理中の type でも 409 でなければ、処理中とみなさない", () => {
      expect(
        api.isIdempotencyKeyInProgress(
          new api.ApiProblemError(400, { ...inProgressProblem, status: 400 }),
        ),
      ).toBeFalsy();
    });
  });

  describe("isStateConflict", () => {
    it("処理中でない 409 だけを true にする", () => {
      expect(api.isStateConflict(new api.ApiProblemError(409, versionConflictProblem))).toBe(true);
      expect(api.isStateConflict(new api.ApiProblemError(409, undefined))).toBe(true);
      expect(api.isStateConflict(new api.ApiProblemError(409, inProgressProblem))).toBeFalsy();
      expect(api.isStateConflict(new api.ApiProblemError(422, undefined))).toBeFalsy();
      expect(api.isStateConflict(new TypeError("Failed to fetch"))).toBeFalsy();
    });
  });
});
