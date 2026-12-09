import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { cn } from "@frontend/ui/lib/utils";
import type { ReactElement } from "react";

const Sheet = ({ ...props }: SheetPrimitive.Root.Props): ReactElement => (
  <SheetPrimitive.Root data-slot="sheet" {...props} />
);

const SheetContent = ({
  className,
  children,
  ...props
}: SheetPrimitive.Popup.Props): ReactElement => (
  <SheetPrimitive.Portal data-slot="sheet-portal" keepMounted>
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      className="fixed inset-0 z-50 bg-black/10 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs"
    />
    <SheetPrimitive.Popup
      data-slot="sheet-content"
      className={cn(
        "fixed inset-y-0 left-0 z-50 flex h-full w-3/4 flex-col gap-4 border-r bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg transition duration-200 ease-in-out data-ending-style:-translate-x-10 data-ending-style:opacity-0 data-starting-style:-translate-x-10 data-starting-style:opacity-0 sm:max-w-sm",
        className,
      )}
      {...props}
    >
      {children}
    </SheetPrimitive.Popup>
  </SheetPrimitive.Portal>
);

const SheetTitle = ({ className, ...props }: SheetPrimitive.Title.Props): ReactElement => (
  <SheetPrimitive.Title
    data-slot="sheet-title"
    className={cn("font-heading text-base font-medium text-foreground", className)}
    {...props}
  />
);

const SheetDescription = ({
  className,
  ...props
}: SheetPrimitive.Description.Props): ReactElement => (
  <SheetPrimitive.Description
    data-slot="sheet-description"
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
);

export { Sheet, SheetContent, SheetDescription, SheetTitle };
