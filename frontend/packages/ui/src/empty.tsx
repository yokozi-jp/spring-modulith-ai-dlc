import { cn } from "@frontend/ui/lib/utils";
import type { ComponentProps, ReactElement } from "react";

const Empty = ({ className, ...props }: ComponentProps<"div">): ReactElement => (
  <div
    data-slot="empty"
    className={cn(
      "flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-4 rounded-xl border-dashed p-6 text-center text-balance",
      className,
    )}
    {...props}
  />
);

const EmptyHeader = ({ className, ...props }: ComponentProps<"div">): ReactElement => (
  <div
    data-slot="empty-header"
    className={cn("flex max-w-sm flex-col items-center gap-2", className)}
    {...props}
  />
);

/** 見出しの階層は画面ごとに違うので、既定は h2 にし、画面の主題なら `level={1}` にする。 */
const EmptyTitle = ({
  className,
  level = 2,
  ...props
}: ComponentProps<"h2"> & { level?: 1 | 2 | 3 }): ReactElement => {
  const Heading = `h${level}` as const;
  return (
    <Heading
      data-slot="empty-title"
      className={cn(
        "font-heading font-medium tracking-tight",
        level === 1 ? "text-2xl" : "text-sm",
        className,
      )}
      {...props}
    />
  );
};

const EmptyDescription = ({ className, ...props }: ComponentProps<"p">): ReactElement => (
  <p
    data-slot="empty-description"
    className={cn(
      "text-sm/relaxed text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary",
      className,
    )}
    {...props}
  />
);

const EmptyContent = ({ className, ...props }: ComponentProps<"div">): ReactElement => (
  <div
    data-slot="empty-content"
    className={cn(
      "flex w-full max-w-sm min-w-0 flex-col items-center gap-2.5 text-sm text-balance",
      className,
    )}
    {...props}
  />
);

export { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle };
