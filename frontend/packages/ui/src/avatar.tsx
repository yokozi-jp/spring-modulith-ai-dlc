import { Avatar as AvatarPrimitive } from "@base-ui/react/avatar";
import { cn } from "@frontend/ui/lib/utils";
import type { ReactElement } from "react";

const Avatar = ({ className, ...props }: AvatarPrimitive.Root.Props): ReactElement => (
  <AvatarPrimitive.Root
    data-slot="avatar"
    className={cn(
      "group/avatar relative flex size-8 shrink-0 rounded-full select-none after:absolute after:inset-0 after:rounded-full after:border after:border-border after:mix-blend-darken dark:after:mix-blend-lighten",
      className,
    )}
    {...props}
  />
);

const AvatarFallback = ({ className, ...props }: AvatarPrimitive.Fallback.Props): ReactElement => (
  <AvatarPrimitive.Fallback
    data-slot="avatar-fallback"
    className={cn(
      "flex size-full items-center justify-center rounded-full bg-muted text-sm text-muted-foreground",
      className,
    )}
    {...props}
  />
);

export { Avatar, AvatarFallback };
