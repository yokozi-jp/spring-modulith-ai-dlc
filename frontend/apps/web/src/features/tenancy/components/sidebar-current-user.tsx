import { useFindCurrentUser } from "@frontend/api/endpoints/tenancy/tenancy";
import { Avatar, AvatarFallback } from "@frontend/ui/avatar";
import type { ReactElement } from "react";

const segmenter = new Intl.Segmenter();

// 名前の先頭の 1 文字（書記素）。名前が無いときはメールアドレスの先頭の 1 文字にする。
const initialOf = (text: string | undefined): string =>
  segmenter
    .segment(text ?? "")
    .containing(0)
    ?.segment.toUpperCase() ?? "?";

// アプリシェルのサイドバーの欄は、読み込み中も失敗も何も出さず、画面の残りを使える状態に保つ（docs/frontend/routing-and-state.md）。
export const SidebarCurrentUser = (): ReactElement | undefined => {
  const { data } = useFindCurrentUser();

  if (data === undefined) {
    return undefined;
  }
  const { name, email } = data.data;
  return (
    <div className="flex items-center gap-2 p-2 text-sm group-data-[state=collapsed]:p-0">
      <Avatar aria-hidden>
        <AvatarFallback>{initialOf(name ?? email)}</AvatarFallback>
      </Avatar>
      <div className="grid min-w-0 flex-1 leading-tight group-data-[state=collapsed]:sr-only">
        <span className="font-medium wrap-anywhere">{name}</span>
        <span className="text-xs wrap-anywhere text-muted-foreground">{email}</span>
      </div>
    </div>
  );
};
