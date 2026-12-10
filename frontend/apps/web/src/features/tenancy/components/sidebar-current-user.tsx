import { maskedCsrfToken } from "@frontend/api/csrf";
import { useFindCurrentUser } from "@frontend/api/endpoints/tenancy/tenancy";
import { Avatar, AvatarFallback } from "@frontend/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@frontend/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@frontend/ui/sidebar";
import { ChevronsUpDownIcon, LogOutIcon } from "lucide-react";
import { useId, useRef } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { resetTelemetrySession } from "@/lib/telemetry";

const segmenter = new Intl.Segmenter();

// 名前の先頭の 1 文字（書記素）。名前が無いときはメールアドレスの先頭の 1 文字にする。
const initialOf = (text: string | undefined): string =>
  segmenter
    .segment(text ?? "")
    .containing(0)
    ?.segment.toUpperCase() ?? "?";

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

// ログアウトのフォームの ref callback。送信を 1 回に絞り、テレメトリの session を切り替えてから送る。
// ログアウトの後に bfcache から戻った画面は、DOM と QueryClient の業務データを残している。
// 読み直して memory を捨てる。session が切れていればログインへ進み、POST が失敗していれば新しい文書でログアウトし直せる。
// module の関数で同一性が変わらないので、listener は form の表示から破棄まで一度だけ付く。
const watchLogoutForm = (form: HTMLFormElement): (() => void) => {
  let isStarted = false;
  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (isStarted) {
      return;
    }
    isStarted = true;
    void submitAfterSessionReset(form);
  };
  const reloadAfterLogoutRestore = (event: PageTransitionEvent): void => {
    if (event.persisted && isStarted) {
      globalThis.location.reload();
    }
  };
  form.addEventListener("submit", handleSubmit);
  globalThis.addEventListener("pageshow", reloadAfterLogoutRestore);
  return () => {
    form.removeEventListener("submit", handleSubmit);
    globalThis.removeEventListener("pageshow", reloadAfterLogoutRestore);
  };
};

// アプリシェルのサイドバーの欄は、読み込み中も失敗も何も出さず、画面の残りを使える状態に保つ（docs/frontend/routing-and-state.md）。
// 押すとメニューを開き、名前とメールアドレスと、ログアウトを出す。
export const SidebarCurrentUser = (): ReactElement | undefined => {
  const { t } = useTranslation();
  const { data } = useFindCurrentUser();
  const logoutFormId = useId();
  // メニューを body の直下でなくサイドバーの中へ描画し、landmark の中に置く（axe の region）。
  const menuContainer = useRef<HTMLLIElement>(null);

  if (data === undefined) {
    return undefined;
  }
  const { name, email } = data.data;
  const avatar = (
    <Avatar aria-hidden>
      <AvatarFallback>{initialOf(name ?? email)}</AvatarFallback>
    </Avatar>
  );
  return (
    <SidebarMenu>
      <SidebarMenuItem ref={menuContainer}>
        {/* メニューは閉じると消えるので、フォームはメニューの外に置き、項目から form 属性で送る。 */}
        <form id={logoutFormId} ref={watchLogoutForm} method="post" action="/logout">
          {/* 値は submitAfterSessionReset が送信の直前に入れる。 */}
          <input type="hidden" name="_csrf" />
        </form>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={(props) => (
              <SidebarMenuButton size="lg" tooltip={name ?? email ?? ""} {...props} />
            )}
          >
            {avatar}
            {/* ボタンの高さは決まっているので、長い名前は省略し、メニューの中で全体を出す。 */}
            <span className="grid min-w-0 flex-1 leading-tight">
              <span className="truncate font-medium">{name}</span>
              <span className="truncate text-xs text-muted-foreground">{email}</span>
            </span>
            <ChevronsUpDownIcon className="ml-auto" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" container={menuContainer}>
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                <div className="flex items-center gap-2">
                  {avatar}
                  <div className="grid min-w-0 flex-1 leading-tight">
                    <span className="text-sm font-medium wrap-anywhere text-foreground">
                      {name}
                    </span>
                    <span className="font-normal wrap-anywhere">{email}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuItem
                nativeButton
                render={(props) => <button {...props} type="submit" form={logoutFormId} />}
              >
                <LogOutIcon />
                {t("logout")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
};
