import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import { Button } from "@frontend/ui/button";
import { cn } from "@frontend/ui/lib/utils";
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import type { ComponentProps, ReactElement } from "react";

const toast = ToastPrimitive.createToastManager();

const ToastProvider = ({ ...props }: ToastPrimitive.Provider.Props): ReactElement => (
  <ToastPrimitive.Provider {...props} />
);

const ToastPortal = ({ ...props }: ToastPrimitive.Portal.Props): ReactElement => (
  <ToastPrimitive.Portal data-slot="toast-portal" {...props} />
);

const ToastViewport = ({ className, ...props }: ToastPrimitive.Viewport.Props): ReactElement => (
  <ToastPrimitive.Viewport
    data-slot="toast-viewport"
    className={cn(
      "pointer-events-none fixed inset-x-4 bottom-4 z-50 mx-auto w-auto max-w-sm outline-none sm:right-4 sm:left-auto sm:mx-0 sm:w-full",
      className,
    )}
    {...props}
  />
);

const Toast = ({ className, ...props }: ToastPrimitive.Root.Props): ReactElement => (
  <ToastPrimitive.Root
    data-slot="toast"
    className={cn(
      "group/toast pointer-events-auto absolute right-0 bottom-0 z-[calc(1000-var(--toast-index))] w-full origin-bottom rounded-2xl border bg-popover text-popover-foreground shadow-lg will-change-transform outline-none select-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
      "[--gap:0.75rem] [--height:var(--toast-frontmost-height,var(--toast-height))] [--offset-y:calc(var(--toast-offset-y)*-1+calc(var(--toast-index)*var(--gap)*-1)+var(--toast-swipe-movement-y))] [--peek:0.75rem] [--scale:calc(max(0,1-(var(--toast-index)*0.1)))] [--shrink:calc(1-var(--scale))]",
      "h-(--height) transform-[translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*var(--peek))-(var(--shrink)*var(--height))))_scale(var(--scale))] [transition:transform_500ms_cubic-bezier(0.22,1,0.36,1),opacity_500ms,height_150ms]",
      "after:absolute after:top-full after:left-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
      "data-expanded:h-(--toast-height) data-expanded:transform-[translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))]",
      "data-limited:opacity-0 data-starting-style:transform-[translateY(150%)]",
      "[&[data-ending-style]:not([data-limited]):not([data-swipe-direction])]:transform-[translateY(150%)]",
      "data-ending-style:data-[swipe-direction=down]:transform-[translateY(calc(var(--toast-swipe-movement-y)+150%))]",
      "data-ending-style:data-[swipe-direction=left]:transform-[translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
      "data-ending-style:data-[swipe-direction=right]:transform-[translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
      "data-ending-style:data-[swipe-direction=up]:transform-[translateY(calc(var(--toast-swipe-movement-y)-150%))]",
      "data-expanded:data-ending-style:data-[swipe-direction=down]:transform-[translateY(calc(var(--toast-swipe-movement-y)+150%))]",
      "data-expanded:data-ending-style:data-[swipe-direction=left]:transform-[translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
      "data-expanded:data-ending-style:data-[swipe-direction=right]:transform-[translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
      "data-expanded:data-ending-style:data-[swipe-direction=up]:transform-[translateY(calc(var(--toast-swipe-movement-y)-150%))]",
      className,
    )}
    {...props}
  />
);

const ToastContent = ({ className, ...props }: ToastPrimitive.Content.Props): ReactElement => (
  <ToastPrimitive.Content
    data-slot="toast-content"
    className={cn(
      "flex h-full items-center gap-3 overflow-hidden p-4 transition-opacity duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] data-behind:opacity-0 data-expanded:opacity-100",
      className,
    )}
    {...props}
  />
);

const ToastTitle = ({ className, ...props }: ToastPrimitive.Title.Props): ReactElement => (
  <ToastPrimitive.Title
    data-slot="toast-title"
    className={cn("text-sm font-medium", className)}
    {...props}
  />
);

const ToastDescription = ({
  className,
  ...props
}: ToastPrimitive.Description.Props): ReactElement => (
  <ToastPrimitive.Description
    data-slot="toast-description"
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
);

const renderCloseButton = (props: ComponentProps<"button">): ReactElement => (
  <Button variant="ghost" size="icon-sm" {...props} />
);

// 上流は英語の aria-label="Close toast" を持つ。文言は packages/ui に持てないので、呼び出し側が aria-label を渡す。
const ToastClose = ({
  className,
  children,
  render = renderCloseButton,
  ...props
}: ToastPrimitive.Close.Props): ReactElement => (
  <ToastPrimitive.Close
    data-slot="toast-close"
    render={render}
    className={cn(
      "relative shrink-0 text-muted-foreground after:absolute after:-inset-2 after:content-[''] hover:text-foreground",
      className,
    )}
    {...props}
  >
    {children ?? <XIcon aria-hidden="true" />}
  </ToastPrimitive.Close>
);

const toastIcons: Partial<Record<string, ReactElement>> = {
  success: <CircleCheckIcon aria-hidden="true" />,
  info: <InfoIcon aria-hidden="true" />,
  warning: <TriangleAlertIcon aria-hidden="true" />,
  error: <OctagonXIcon className="text-destructive" aria-hidden="true" />,
  loading: <Loader2Icon className="animate-spin" aria-hidden="true" />,
};

const ToastIcon = ({ type }: { type: string | undefined }): ReactElement | undefined => {
  const icon = type === undefined ? undefined : toastIcons[type];
  return icon === undefined ? undefined : (
    <span
      data-slot="toast-icon"
      className="shrink-0 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4"
    >
      {icon}
    </span>
  );
};

const ToastList = ({ closeLabel }: { closeLabel: string }): ReactElement[] => {
  const { toasts } = ToastPrimitive.useToastManager();

  return toasts.map((toastItem) => (
    <Toast key={toastItem.id} toast={toastItem}>
      <ToastContent>
        <ToastIcon type={toastItem.type} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <ToastTitle />
          <ToastDescription />
        </div>
        <ToastClose aria-label={closeLabel} />
      </ToastContent>
    </Toast>
  ));
};

/**
 * 通知を出す領域。アプリのルートに 1 つ置き、通知は toast.add で出す。
 * 文言は packages/ui に持てないので、領域の名前（label）と閉じるボタンの名前（closeLabel）を呼び出し側が渡す（上流と Base UI は英語を持つ）。
 */
const Toaster = ({
  children,
  toastManager = toast,
  label,
  closeLabel,
  ...props
}: ToastPrimitive.Provider.Props & { label: string; closeLabel: string }): ReactElement => (
  <ToastProvider toastManager={toastManager} {...props}>
    {children}
    <ToastPortal>
      <ToastViewport aria-label={label}>
        <ToastList closeLabel={closeLabel} />
      </ToastViewport>
    </ToastPortal>
  </ToastProvider>
);

export { Toaster, toast };
