import { cn } from "@frontend/ui/lib/utils";
import type { ComponentProps, ReactElement } from "react";

const Label = ({ className, ...props }: ComponentProps<"label">): ReactElement => (
  // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- 部品の内側では対象が分からない。
  <label
    data-slot="label"
    className={cn(
      "flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
      className,
    )}
    {...props}
  />
);

export { Label };
