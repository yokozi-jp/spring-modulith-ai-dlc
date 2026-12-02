import { maskedCsrfToken } from "@frontend/api/csrf";
import { Button } from "@frontend/ui/button";
import { Outlet } from "@tanstack/react-router";
import { useRef } from "react";
import type { SubmitEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { resetTelemetrySession } from "@/lib/telemetry";

const submitAfterSessionReset = async (form: HTMLFormElement): Promise<void> => {
  try {
    await resetTelemetrySession();
  } catch {
    // テレメトリの失敗で logout を止めない。
  }
  HTMLFormElement.prototype.submit.call(form);
};

export const AppShell = (): ReactElement => {
  const { t } = useTranslation();
  const logoutStarted = useRef(false);
  // ログアウトの後に bfcache から戻った画面は、DOM と QueryClient の業務データを残している。
  // 読み直して memory を捨てる。session が切れていればログインへ進み、POST が失敗していれば新しい文書でログアウトし直せる。
  // React Compiler が関数を安定させるので、listener は form の表示から破棄まで一度だけ付く。
  const reloadAfterLogoutRestore = (event: PageTransitionEvent): void => {
    if (event.persisted && logoutStarted.current) {
      globalThis.location.reload();
    }
  };
  const watchPageShow = (): (() => void) => {
    globalThis.addEventListener("pageshow", reloadAfterLogoutRestore);
    return () => {
      globalThis.removeEventListener("pageshow", reloadAfterLogoutRestore);
    };
  };
  const submitLogout = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (logoutStarted.current) {
      return;
    }
    logoutStarted.current = true;
    void submitAfterSessionReset(event.currentTarget);
  };

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="flex items-center justify-between border-b px-6 py-3 sm:px-10">
        <p className="font-semibold">{t("title")}</p>
        <form ref={watchPageShow} method="post" action="/logout" onSubmit={submitLogout}>
          {/* render 時に Cookie を読む。token はログインとログアウトの全画面遷移でしか入れ替わらないため。 */}
          <input type="hidden" name="_csrf" value={maskedCsrfToken()} />
          <Button type="submit" variant="outline" size="sm">
            {t("logout")}
          </Button>
        </form>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
};
