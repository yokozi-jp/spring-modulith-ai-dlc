// 配信点が振り分けるパスと、index.html を返す条件。開発サーバー、preview、CloudFront が同じ値を読む（ADR-148）。

/**
 * バックエンドへ振り分けるパスの prefix。prefix 自身と、その下のパスを振り分ける（ADR-014）。
 * /actuator、/v3/api-docs、/swagger-ui、/error は、どの環境でも振り分けない（ADR-061、ADR-148）。
 */
export const backendPrefixes = ["/api", "/oauth2", "/login", "/logout"] as const;

/**
 * ブラウザのテレメトリの受け口。完全一致で Collector へ振り分け、資格情報の header を消す（ADR-068）。
 * バックエンドへは送らない。
 */
export const telemetryPaths = { collect: "/collect", cspReport: "/csp-report" } as const;

/**
 * backendPrefixes に一致する Vite の proxy の key。
 * path の segment の境界で一致させるので、/login と /login/** には一致し、/login-failed には一致しない。
 */
export const backendProxyKey = `^(${backendPrefixes.join("|")})(/|$)`;

/**
 * バックエンドにも Collector にも振り分けないパスで、index.html を返すか。
 * 画面のパスは SPA が描画するので、GET と HEAD で、最後の segment に "." を含まないパスに返す。
 * "." を含むパスはファイルの要求なので、無ければ 4xx のままにする。
 * 要求の Accept には依存しない。
 */
export const servesIndexHtml = (method: string, pathname: string): boolean =>
  (method === "GET" || method === "HEAD") &&
  !pathname.slice(pathname.lastIndexOf("/") + 1).includes(".");
