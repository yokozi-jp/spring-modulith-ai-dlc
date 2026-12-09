import { maskedCsrfToken } from "@frontend/api/csrf";
import { Button } from "@frontend/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@frontend/ui/sidebar";
import { Link, Outlet } from "@tanstack/react-router";
import { UsersIcon } from "lucide-react";
import { useRef } from "react";
import type { SubmitEvent, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { resetTelemetrySession } from "@/lib/telemetry";

const submitAfterSessionReset = async (form: HTMLFormElement): Promise<void> => {
  try {
    await resetTelemetrySession();
  } catch {
    // テレメトリの失敗で logout を止めない。
  }
  // __Host-XSRF-TOKEN は全タブで共有し、別のタブのログインでも入れ替わるため、送信の直前に Cookie を読む。
  const field = form.elements.namedItem("_csrf");
  if (field instanceof HTMLInputElement) {
    field.value = maskedCsrfToken();
  }
  HTMLFormElement.prototype.submit.call(form);
};

// テナントなど、業務の層に属するサイドバーの上部は、route が組んで渡す（docs/frontend/architecture.md）。
export const AppShell = ({ sidebarHeader }: { sidebarHeader?: ReactNode }): ReactElement => {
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
    <SidebarProvider>
      <Sidebar mobileTitle={t("nav.title")} mobileDescription={t("nav.description")}>
        <SidebarHeader>{sidebarHeader}</SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton render={<Link to="/members" />}>
                    <UsersIcon />
                    <span>{t("nav.members")}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <header className="flex items-center gap-2 border-b px-4 py-2">
          <SidebarTrigger aria-label={t("nav.toggle")} />
          <p className="font-semibold">{t("title")}</p>
          <form
            ref={watchPageShow}
            className="ml-auto"
            method="post"
            action="/logout"
            onSubmit={submitLogout}
          >
            {/* 値は submitAfterSessionReset が送信の直前に入れる。 */}
            <input type="hidden" name="_csrf" />
            <Button type="submit" variant="outline" size="sm">
              {t("logout")}
            </Button>
          </form>
        </header>
        <main className="flex-1">
          <Outlet />
        </main>
        <footer className="border-t px-4 py-3 text-center text-xs text-muted-foreground">
          {t("copyright")}
        </footer>
      </SidebarInset>
    </SidebarProvider>
  );
};
