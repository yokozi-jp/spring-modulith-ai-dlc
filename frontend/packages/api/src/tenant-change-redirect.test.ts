import { describe, expect, it, vi } from "vite-plus/test";
import type { Mock } from "vite-plus/test";

import { ApiProblemError } from "./api-error";
import { createTenantChangeRedirect } from "./tenant-change-redirect";

type Redirect = ReturnType<typeof createTenantChangeRedirect>;

const forbidden = (type: string): ApiProblemError =>
  new ApiProblemError(403, { type, title: "Forbidden", status: 403 });
const tenantMismatch = forbidden("/problems/tenant-mismatch");
const switchesTenant = { switchesTenant: true } as const;
// テナントを選び直さない mutation の meta。生成の mutation は meta を持たない。
const otherMutation = undefined;

const startSwitch = (redirect: Redirect): void => {
  redirect.onMutate(switchesTenant);
};
const switchSucceeded = (redirect: Redirect): void => {
  redirect.onMutate(switchesTenant);
  redirect.onSettled(switchesTenant, null);
};
const mismatchArrived = (redirect: Redirect): void => {
  redirect.onError(tenantMismatch);
};
const stayActive = (): void => {
  // 選び直さず、不一致の 403 も受けない文書のまま bfcache へ入る。
};

/** bfcache から戻ったことを知らせる pageshow。Node は PageTransitionEvent を持たないので、Event に persisted を足す。 */
const pageShow = (persisted: boolean): Event => Object.assign(new Event("pageshow"), { persisted });

const prepareRedirect = (): {
  redirect: Redirect;
  page: EventTarget;
  assign: Mock<(url: string) => void>;
  reload: Mock<() => void>;
} => {
  const assign = vi.fn<(url: string) => void>();
  const reload = vi.fn<() => void>();
  vi.stubGlobal("location", { assign, reload });
  const page = new EventTarget();
  return { redirect: createTenantChangeRedirect(page), page, assign, reload };
};

describe("createTenantChangeRedirect", () => {
  it("不一致の 403 では、API を呼ばない /tenant-changed へ 1 回だけ移り、移り始めた後は取り直させない", () => {
    const { redirect, assign } = prepareRedirect();

    redirect.onError(tenantMismatch);
    redirect.onError(tenantMismatch);

    expect(assign).toHaveBeenCalledExactlyOnceWith("/tenant-changed");
    expect(redirect.isLeaving()).toBe(true);
  });

  it.each([
    ["権限不足", "about:blank"],
    ["テナントを選ぶ前", "/problems/tenant-not-selected"],
  ])("%s の 403 では移らない", (_name, type) => {
    const { redirect, assign } = prepareRedirect();

    redirect.onError(forbidden(type));

    expect(assign).not.toHaveBeenCalled();
    expect(redirect.isLeaving()).toBeFalsy();
  });

  it("選び直している間の不一致の 403 では移らず、選び直しが成功したら、文書を / で 1 回だけ読み直す", () => {
    const { redirect, assign } = prepareRedirect();

    startSwitch(redirect);
    redirect.onError(tenantMismatch);
    redirect.onSettled(otherMutation, null);
    redirect.onSettled(switchesTenant, null);
    redirect.onError(tenantMismatch);

    expect(assign).toHaveBeenCalledExactlyOnceWith("/");
    expect(redirect.isLeaving()).toBe(true);
  });

  it("選び直しが失敗したら、選択は変わっていないので取り直させ、その後の不一致の 403 で /tenant-changed へ移る", () => {
    const { redirect, assign } = prepareRedirect();

    startSwitch(redirect);
    redirect.onSettled(switchesTenant, new ApiProblemError(503, undefined));

    expect(redirect.isLeaving()).toBeFalsy();
    redirect.onError(tenantMismatch);
    expect(assign).toHaveBeenCalledExactlyOnceWith("/tenant-changed");
  });

  it("テナントを選び直さない mutation は、成功しても移らず、不一致の 403 の見張りを止めない", () => {
    const { redirect, assign } = prepareRedirect();

    redirect.onMutate(otherMutation);
    redirect.onSettled(otherMutation, null);

    expect(redirect.isLeaving()).toBeFalsy();
    redirect.onError(tenantMismatch);
    expect(assign).toHaveBeenCalledExactlyOnceWith("/tenant-changed");
  });

  it("/tenant-changed へ移り始めた後に選び直しが成功しても、もう一度は移らない", () => {
    const { redirect, assign } = prepareRedirect();

    mismatchArrived(redirect);
    switchSucceeded(redirect);

    expect(assign).toHaveBeenCalledExactlyOnceWith("/tenant-changed");
  });

  it.each([
    { moment: "選び直している間", arrange: startSwitch, reloads: 1 },
    { moment: "/ へ移り始めた後", arrange: switchSucceeded, reloads: 1 },
    { moment: "/tenant-changed へ移り始めた後", arrange: mismatchArrived, reloads: 1 },
    { moment: "選び直していない間", arrange: stayActive, reloads: 0 },
  ])(
    "$moment に bfcache へ入った文書は、戻った表示でだけ $reloads 回読み直す",
    ({ arrange, reloads }) => {
      const { redirect, page, reload } = prepareRedirect();
      arrange(redirect);

      // 最初の読み込みの pageshow は persisted が false で、読み直さない。
      page.dispatchEvent(pageShow(false));
      page.dispatchEvent(pageShow(true));

      expect(reload).toHaveBeenCalledTimes(reloads);
    },
  );
});
