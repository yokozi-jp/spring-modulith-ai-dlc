// oxlint-disable-next-line import/no-nodejs-modules -- ZAP の script と plan と OpenAPI の契約を、ZAP と同じファイルから読む。
import { readFileSync } from "node:fs";
// oxlint-disable-next-line import/no-nodejs-modules -- ZAP の httpsender script を、ZAP の Java の型の代わりを入れた文脈で評価する。
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vite-plus/test";

const readRepoFile = (path: string): string =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");

const quotedUuid = /^"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"$/u;

const orderId = "5f0c2a8e-7d1b-4c3a-9e6f-1a2b3c4d5e6f";
const productId = "0b6c8f6e-2f4a-4c1e-9d3b-7a1e5c2d4f60";
const adminId = "11111111-1111-4111-8111-111111111111";
const memberId = "22222222-2222-4222-8222-222222222222";

interface Exchange {
  method?: string;
  url: string;
  headers?: Record<string, string>;
  status?: number;
  body?: string;
}

interface Sent {
  path: string;
  query: string | null;
  headers: Map<string, string>;
}

interface Fake {
  message: object;
  sent: Sent;
  sentUrl: () => string;
}

interface Script {
  sendingRequest: (message: object) => void;
  responseReceived: (message: object) => void;
  ID_SOURCES: Record<string, { list: string }>;
}

const isScript = (context: object): context is Script =>
  "sendingRequest" in context && "responseReceived" in context && "ID_SOURCES" in context;

// ZAP の HttpMessage のうち、script が使うメソッドだけを持つ偽物。送った URL と header を読み返せる。
// oxlint-disable unicorn/no-null -- 値の無い query と header は、ZAP の Java の API と同じく null を返す。
const fakeMessage = ({
  method = "GET",
  url,
  headers = {},
  status = 200,
  body = "",
}: Exchange): Fake => {
  const parsed = new URL(url);
  const sent: Sent = {
    path: parsed.pathname,
    query: parsed.search === "" ? null : parsed.search.slice(1),
    headers: new Map(Object.entries(headers)),
  };
  const uri = {
    getHost: () => parsed.hostname,
    getPort: () => Number(parsed.port),
    getEscapedPath: () => sent.path,
    setEscapedPath: (path: string) => {
      sent.path = path;
    },
    getEscapedQuery: () => sent.query,
    setEscapedQuery: (query: string) => {
      sent.query = query;
    },
  };
  const requestHeader = {
    getMethod: () => method,
    getURI: () => uri,
    getHeader: (name: string) => sent.headers.get(name) ?? null,
    setHeader: (name: string, value: string) => sent.headers.set(name, value),
  };
  const message = {
    getRequestHeader: () => requestHeader,
    getResponseHeader: () => ({ getStatusCode: () => status }),
    getResponseBody: () => ({ toString: () => body }),
  };
  const sentUrl = (): string =>
    `${parsed.origin}${sent.path}${sent.query === null ? "" : `?${sent.query}`}`;
  return { message, sent, sentUrl };
};

// script を ZAP と同じく 1 回だけ評価し、global var は評価ごとに空から始める。
const loadScript = (): {
  script: Script;
  send: (exchange: Exchange) => Fake;
  receive: (exchange: Exchange) => void;
} => {
  const globalVars = new Map<string, string>();
  const javaTypes: Record<string, unknown> = {
    "org.zaproxy.zap.extension.script.ScriptVars": {
      getGlobalVar: (key: string) => globalVars.get(key) ?? null,
      setGlobalVar: (key: string, value: string) => globalVars.set(key, value),
    },
    "java.util.UUID": { randomUUID: () => ({ toString: () => crypto.randomUUID() }) },
  };
  // oxlint-enable unicorn/no-null
  const context = { Java: { type: (name: string) => javaTypes[name] } };
  runInNewContext(readRepoFile("docker/zap/scripts/httpsender/valid-inputs.js"), context);
  if (!isScript(context)) {
    throw new TypeError("valid-inputs.js does not define the ZAP callbacks");
  }
  const script = context;
  const send = (exchange: Exchange): Fake => {
    const fake = fakeMessage(exchange);
    script.sendingRequest(fake.message);
    return fake;
  };
  const receive = (exchange: Exchange): void => {
    script.responseReceived(fakeMessage(exchange).message);
  };
  return { script, send, receive };
};

const target = "http://localhost:4173";

const listed = (items: unknown[]): string => JSON.stringify({ items });

describe("ZAP の valid-inputs.js", () => {
  it("一覧の応答から保存した ID で、パスとクエリの変数名を置き換える", () => {
    const { send, receive } = loadScript();
    receive({ url: `${target}/api/v1/orders`, body: listed([{ orderId }]) });
    receive({ url: `${target}/api/v1/products`, body: listed([{ productId }]) });
    receive({
      url: `${target}/api/v1/current-tenant/members`,
      body: listed([
        { role: "ADMIN", userId: adminId },
        { role: "MEMBER", userId: memberId },
      ]),
    });

    expect(send({ url: `${target}/api/v1/orders/orderId/lines` }).sentUrl()).toBe(
      `${target}/api/v1/orders/${orderId}/lines`,
    );
    expect(send({ url: `${target}/api/v1/payments?orderId=orderId` }).sentUrl()).toBe(
      `${target}/api/v1/payments?orderId=${orderId}`,
    );
    expect(send({ url: `${target}/api/v1/products/productId` }).sentUrl()).toBe(
      `${target}/api/v1/products/${productId}`,
    );
    expect(
      send({
        method: "DELETE",
        url: `${target}/api/v1/current-tenant/members/userId?lockNo=1`,
      }).sentUrl(),
    ).toBe(`${target}/api/v1/current-tenant/members/${memberId}?lockNo=1`);
  });

  it("変数名と完全に一致しない攻撃の入力は置き換えない", () => {
    const { send, receive } = loadScript();
    receive({ url: `${target}/api/v1/orders`, body: listed([{ orderId }]) });
    const attacks = [
      `${target}/api/v1/orders/orderId%27%20OR%20%271%27=%271`,
      `${target}/api/v1/orders/..%2ForderId`,
      `${target}/api/v1/payments?orderId=orderId%3Cscript%3E`,
      `${target}/api/v1/payments?orderId=`,
    ];

    for (const url of attacks) {
      expect(send({ url }).sentUrl()).toBe(url);
    }
  });

  it("ID を保存する前は、変数名をそのまま送る", () => {
    const { send } = loadScript();

    expect(send({ url: `${target}/api/v1/orders/orderId` }).sentUrl()).toBe(
      `${target}/api/v1/orders/orderId`,
    );
  });

  it("userId には MEMBER の ID だけを保存し、ADMIN だけの一覧では前の値を保つ", () => {
    const { send, receive } = loadScript();
    const members = `${target}/api/v1/current-tenant/members`;
    receive({ url: members, body: listed([{ role: "ADMIN", userId: adminId }]) });

    expect(send({ method: "PUT", url: `${members}/userId` }).sentUrl()).toBe(`${members}/userId`);

    receive({ url: members, body: listed([{ role: "MEMBER", userId: memberId }]) });
    receive({ url: members, body: listed([{ role: "ADMIN", userId: adminId }]) });

    expect(send({ method: "PUT", url: `${members}/userId` }).sentUrl()).toBe(
      `${members}/${memberId}`,
    );
  });

  it("一覧の API でない応答と 200 でない応答からは保存しない", () => {
    const { send, receive } = loadScript();
    const body = listed([{ orderId }]);
    receive({ url: `${target}/api/v1/orders`, status: 400, body });
    receive({ url: `${target}/api/v1/orders/${orderId}`, body });
    receive({ method: "POST", url: `${target}/api/v1/orders`, body });
    receive({ url: "http://127.0.0.1:8081/api/v1/orders", body });
    receive({ url: `${target}/api/v1/orders`, body: "<html></html>" });

    expect(send({ url: `${target}/api/v1/orders/orderId` }).sentUrl()).toBe(
      `${target}/api/v1/orders/orderId`,
    );
  });

  it("更新系の要求には、要求ごとに新しい Idempotency-Key を付ける", () => {
    const { send } = loadScript();
    const example = '"8e03978e-40d5-43e8-bc93-6894a57f9324"';

    for (const method of ["POST", "PUT", "DELETE"]) {
      const first = send({ method, url: `${target}/api/v1/orders` }).sent.headers.get(
        "Idempotency-Key",
      );
      const second = send({
        method,
        url: `${target}/api/v1/orders`,
        headers: { "Idempotency-Key": example },
      }).sent.headers.get("Idempotency-Key");

      expect(first).toMatch(quotedUuid);
      expect(second).toMatch(quotedUuid);
      expect(new Set([first, second, example]).size).toBe(3);
    }
  });

  it("GET には Idempotency-Key を付けず、形式の正しくないキーは変えない", () => {
    const { send } = loadScript();

    expect(
      send({ url: `${target}/api/v1/orders` }).sent.headers.has("Idempotency-Key"),
    ).toBeFalsy();

    for (const invalid of ["8e03978e-40d5-43e8-bc93-6894a57f9324", '"orderId"', ""]) {
      expect(
        send({
          method: "POST",
          url: `${target}/api/v1/orders`,
          headers: { "Idempotency-Key": invalid },
        }).sent.headers.get("Idempotency-Key"),
      ).toBe(invalid);
    }
  });

  it("OpenAPI の契約の UUID のパスとクエリの変数は、すべて一覧の API から ID を取る", () => {
    const contract = readRepoFile("openapi/openapi.yaml");
    // springdoc は parameter を "- description:" から始まる 6 字下げの項目で書き、schema をその中に入れる。
    const uuidParameters = contract
      .split(/\n {6}- /u)
      .map((item) => item.split(/\n(?= {0,6}\S)/u)[0] ?? "")
      .filter((item) => /\n {10}format: uuid$/mu.test(item))
      .map((item) => /\n {8}in: (?:path|query)\n {8}name: (?<name>\w+)/u.exec(item)?.groups?.name)
      .filter((name) => name !== undefined);

    const mapped = Object.keys(loadScript().script.ID_SOURCES);

    expect(new Set(uuidParameters)).toStrictEqual(new Set(mapped));
  });

  it("passive と active の plan が script を登録し、一覧の API を operation の前に送る", () => {
    const lists = Object.values(loadScript().script.ID_SOURCES).map(({ list }) => list);

    for (const file of ["passive.yaml", "active.yaml"]) {
      const plan = readRepoFile(`docker/zap/${file}`);
      const openapiJob = plan.indexOf("- type: openapi");

      expect(openapiJob).toBeGreaterThan(0);
      expect(plan).toContain("file: /zap/plans/scripts/httpsender/valid-inputs.js");
      for (const list of lists) {
        const request = plan.indexOf(`- url: ${target}${list}\n`);

        expect(request).toBeGreaterThan(0);
        expect(request).toBeLessThan(openapiJob);
      }
    }
  });
});
