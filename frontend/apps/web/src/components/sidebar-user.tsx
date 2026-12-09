import { Avatar, AvatarFallback } from "@frontend/ui/avatar";
import type { ReactElement } from "react";

const segmenter = new Intl.Segmenter();

// 名前の先頭の 1 文字（書記素）。名前が無いときはメールアドレスの先頭の 1 文字にする。
const initialOf = (text: string | undefined): string =>
  segmenter
    .segment(text ?? "")
    .containing(0)
    ?.segment.toUpperCase() ?? "?";

export const SidebarUser = ({
  name,
  email,
}: {
  name: string | undefined;
  email: string | undefined;
}): ReactElement => (
  <div className="flex items-center gap-2 p-2 text-sm">
    <Avatar aria-hidden>
      <AvatarFallback>{initialOf(name ?? email)}</AvatarFallback>
    </Avatar>
    <div className="grid min-w-0 flex-1 leading-tight">
      <span className="font-medium wrap-anywhere">{name}</span>
      <span className="text-xs wrap-anywhere text-muted-foreground">{email}</span>
    </div>
  </div>
);
