import { cn } from "@frontend/ui/lib/utils";
import type { ComponentProps, ReactElement } from "react";

const FieldSet = ({ className, ...props }: ComponentProps<"fieldset">): ReactElement => (
  <fieldset
    data-slot="field-set"
    className={cn(
      "flex flex-col gap-4 has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3",
      className,
    )}
    {...props}
  />
);

const FieldLegend = ({
  className,
  variant = "legend",
  ...props
}: ComponentProps<"legend"> & { variant?: "legend" | "label" }): ReactElement => (
  <legend
    data-slot="field-legend"
    data-variant={variant}
    className={cn(
      "mb-1.5 font-medium data-[variant=label]:text-sm data-[variant=legend]:text-base",
      className,
    )}
    {...props}
  />
);

export { FieldLegend, FieldSet };
