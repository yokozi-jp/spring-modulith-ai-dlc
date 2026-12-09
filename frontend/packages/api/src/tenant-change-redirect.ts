import type { MutationMeta } from "@tanstack/react-query";

import { isTenantMismatch } from "./api-error";

declare module "@tanstack/react-query" {
  interface Register {
    // switchesTenant の mutation は、セッションの選んだテナントを変える。成功したら createTenantChangeRedirect が文書を / で読み直す。
    mutationMeta: { switchesTenant?: true };
  }
}

/** 別のタブがテナントを切り替えた後に、古い画面が移る、API を呼ばない画面の path（ADR-153）。 */
export const tenantChangedPath = "/tenant-changed";

/**
 * 文書とテナントの関係。
 * active は文書が最初に見たテナントのまま使っている状態で、不一致の 403 は別のタブの切り替えである。
 * switching はこの文書が選び直している状態で、この文書の要求は前のテナントの ID を添えたままなので、不一致は別のタブの切り替えではない。
 * leaving は文書を読み直す遷移を始めた状態で、ほかの状態へ戻らない。
 */
type TenantChangeState = "active" | "switching" | "leaving";

/**
 * QueryCache と MutationCache に渡す、テナントの切り替えの遷移を作る。状態は QueryClient ごとに持つ（ADR-153）。
 * switchesTenant の mutation が成功したら / へ、active の文書の要求が不一致の 403 になったら tenantChangedPath へ、全読み込みで 1 回だけ移る。
 * 移るのは cache なので、選び直しの途中でメニューの component が外れても読み直す。
 * page の pageshow で bfcache から戻った文書が active でなければ、前のテナントの画面を残さないよう読み直す。
 */
export const createTenantChangeRedirect = (
  page: Pick<Window, "addEventListener">,
): {
  onError: (error: unknown) => void;
  onMutate: (meta: MutationMeta | undefined) => void;
  onSettled: (meta: MutationMeta | undefined, error: unknown) => void;
  isLeaving: () => boolean;
} => {
  let state: TenantChangeState = "active";
  const leave = (path: string): void => {
    state = "leaving";
    globalThis.location.assign(path);
  };
  page.addEventListener("pageshow", (event) => {
    if (event.persisted && state !== "active") {
      globalThis.location.reload();
    }
  });
  return {
    onError: (error) => {
      if (state === "active" && isTenantMismatch(error)) {
        leave(tenantChangedPath);
      }
    },
    onMutate: (meta) => {
      if (state === "active" && meta?.switchesTenant === true) {
        state = "switching";
      }
    },
    onSettled: (meta, error) => {
      if (state !== "switching" || meta?.switchesTenant !== true) {
        return;
      }
      // 失敗したら選択は変わっていないので、別のタブの切り替えを見張り直す。
      if (error === null) {
        leave("/");
      } else {
        state = "active";
      }
    },
    isLeaving: () => state === "leaving",
  };
};
