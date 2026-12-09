import { Separator as SeparatorPrimitive } from "@base-ui/react/separator";
import { cn } from "@frontend/ui/lib/utils";
import type { ReactElement } from "react";

const Separator = ({
  className,
  orientation = "horizontal",
  ...props
}: SeparatorPrimitive.Props): ReactElement => (
  <SeparatorPrimitive
    data-slot="separator"
    orientation={orientation}
    className={cn(
      "shrink-0 bg-border data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch",
      className,
    )}
    {...props}
  />
);

export { Separator };
