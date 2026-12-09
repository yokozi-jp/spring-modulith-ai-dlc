import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "@frontend/ui/lib/utils";
import { ChevronRightIcon } from "lucide-react";
import type { ComponentProps, ReactElement } from "react";

// 文言は packages/ui に持てないので、landmark の名前は呼び出し側が渡す。
const Breadcrumb = ({
  className,
  ...props
}: ComponentProps<"nav"> & { "aria-label": string }): ReactElement => (
  <nav data-slot="breadcrumb" className={cn(className)} {...props} />
);

const BreadcrumbList = ({ className, ...props }: ComponentProps<"ol">): ReactElement => (
  <ol
    data-slot="breadcrumb-list"
    className={cn(
      "flex flex-wrap items-center gap-1.5 text-sm wrap-break-word text-muted-foreground",
      className,
    )}
    {...props}
  />
);

const BreadcrumbItem = ({ className, ...props }: ComponentProps<"li">): ReactElement => (
  <li
    data-slot="breadcrumb-item"
    className={cn("inline-flex items-center gap-1", className)}
    {...props}
  />
);

const BreadcrumbLink = ({
  className,
  render,
  ...props
}: useRender.ComponentProps<"a">): ReactElement =>
  useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(
      { className: cn("transition-colors hover:text-foreground", className) },
      props,
    ),
    render,
    state: { slot: "breadcrumb-link" },
  });

// 上流の role="link" と aria-disabled は付けない。現在の画面はリンクではなく、aria-current だけで伝える。
const BreadcrumbPage = ({ className, ...props }: ComponentProps<"span">): ReactElement => (
  <span
    data-slot="breadcrumb-page"
    aria-current="page"
    className={cn("font-normal text-foreground", className)}
    {...props}
  />
);

const BreadcrumbSeparator = ({
  children,
  className,
  ...props
}: ComponentProps<"li">): ReactElement => (
  <li
    data-slot="breadcrumb-separator"
    role="presentation"
    aria-hidden="true"
    className={cn("[&>svg]:size-3.5", className)}
    {...props}
  >
    {children ?? <ChevronRightIcon />}
  </li>
);

export {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
};
