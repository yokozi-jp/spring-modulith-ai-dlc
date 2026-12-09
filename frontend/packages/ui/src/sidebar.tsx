import { mergeProps } from "@base-ui/react/merge-props";
import { Button } from "@frontend/ui/button";
import { cn } from "@frontend/ui/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@frontend/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@frontend/ui/tooltip";
import { PanelLeftIcon } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { ComponentProps, ReactElement, ReactNode } from "react";

// Tailwind の md（width >= 48rem）と、すき間なく補い合う。
const mobileQuery = "(width < 48rem)";

const subscribeToMobile = (notify: () => void): (() => void) => {
  const list = globalThis.matchMedia(mobileQuery);
  list.addEventListener("change", notify);
  return () => {
    list.removeEventListener("change", notify);
  };
};

const isMobileNow = (): boolean => globalThis.matchMedia(mobileQuery).matches;

const useIsMobile = (): boolean => useSyncExternalStore(subscribeToMobile, isMobileNow);

interface SidebarContextProps {
  isOpen: boolean;
  isMobile: boolean;
  isOpenMobile: boolean;
  setIsOpenMobile: (isOpen: boolean) => void;
  toggleSidebar: () => void;
}

const SidebarContext = createContext<SidebarContextProps | undefined>(undefined);

const useSidebar = (): SidebarContextProps => {
  const context = useContext(SidebarContext);
  if (context === undefined) {
    throw new Error("useSidebar must be used within a SidebarProvider.");
  }
  return context;
};

const SidebarProvider = ({
  defaultOpen = true,
  className,
  children,
  ...props
}: ComponentProps<"div"> & { defaultOpen?: boolean }): ReactElement => {
  const isMobile = useIsMobile();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [isOpenMobile, setIsOpenMobile] = useState(false);
  const toggleSidebar = useCallback((): void => {
    if (isMobile) {
      setIsOpenMobile((value) => !value);
    } else {
      setIsOpen((value) => !value);
    }
  }, [isMobile]);
  const context = useMemo(
    () => ({ isOpen, isMobile, isOpenMobile, setIsOpenMobile, toggleSidebar }),
    [isOpen, isMobile, isOpenMobile, toggleSidebar],
  );

  return (
    <SidebarContext.Provider value={context}>
      <div
        data-slot="sidebar-wrapper"
        className={cn(
          "group/sidebar-wrapper flex min-h-svh w-full [--sidebar-width-icon:3rem] [--sidebar-width:16rem]",
          className,
        )}
        {...props}
      >
        <TooltipProvider>{children}</TooltipProvider>
      </div>
    </SidebarContext.Provider>
  );
};

const Sidebar = ({
  children,
  label,
  mobileDescription,
}: {
  children: ReactNode;
  label: string;
  mobileDescription: string;
}): ReactElement => {
  const { isMobile, isOpen, isOpenMobile, setIsOpenMobile } = useSidebar();

  if (isMobile) {
    return (
      <Sheet open={isOpenMobile} onOpenChange={setIsOpenMobile}>
        <SheetContent
          data-slot="sidebar"
          className="w-(--sidebar-width) bg-sidebar p-0 text-sidebar-foreground [--sidebar-width:18rem]"
        >
          <SheetTitle className="sr-only">{label}</SheetTitle>
          <SheetDescription className="sr-only">{mobileDescription}</SheetDescription>
          <div className="flex size-full flex-col">{children}</div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <div
      className="group peer hidden text-sidebar-foreground md:block"
      data-state={isOpen ? "expanded" : "collapsed"}
      data-slot="sidebar"
    >
      <div
        data-slot="sidebar-gap"
        className="relative w-(--sidebar-width) bg-transparent transition-[width] duration-200 ease-linear group-data-[state=collapsed]:w-(--sidebar-width-icon)"
      />
      <aside
        aria-label={label}
        data-slot="sidebar-container"
        className="fixed inset-y-0 left-0 z-10 hidden h-svh w-(--sidebar-width) border-r transition-[width] duration-200 ease-linear group-data-[state=collapsed]:w-(--sidebar-width-icon) md:flex"
      >
        <div data-slot="sidebar-inner" className="flex size-full flex-col bg-sidebar">
          {children}
        </div>
      </aside>
    </div>
  );
};

const SidebarTrigger = ({
  className,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Button>, "children"> & { "aria-label": string }): ReactElement => {
  const { isMobile, isOpen, isOpenMobile, toggleSidebar } = useSidebar();

  return (
    <Button
      aria-expanded={isMobile ? isOpenMobile : isOpen}
      data-slot="sidebar-trigger"
      variant="ghost"
      size="icon-sm"
      className={className}
      onClick={(event) => {
        onClick?.(event);
        toggleSidebar();
      }}
      {...props}
    >
      <PanelLeftIcon />
    </Button>
  );
};

const SidebarRail = ({ "aria-label": label }: { "aria-label": string }): ReactElement => {
  const { isOpen, toggleSidebar } = useSidebar();

  return (
    <button
      type="button"
      aria-expanded={isOpen}
      aria-label={label}
      data-slot="sidebar-rail"
      tabIndex={-1}
      onClick={toggleSidebar}
      className="absolute inset-y-0 -right-4 z-20 hidden w-4 -translate-x-1/2 cursor-w-resize transition-all ease-linear group-data-[state=collapsed]:cursor-e-resize after:absolute after:inset-y-0 after:left-1/2 after:w-[2px] hover:after:bg-sidebar-border md:flex"
    />
  );
};

const SidebarInset = ({ className, ...props }: ComponentProps<"div">): ReactElement => (
  <div
    data-slot="sidebar-inset"
    className={cn("relative flex w-full min-w-0 flex-1 flex-col bg-background", className)}
    {...props}
  />
);

const SidebarHeader = ({ className, ...props }: ComponentProps<"div">): ReactElement => (
  <div data-slot="sidebar-header" className={cn("flex flex-col gap-2 p-2", className)} {...props} />
);

const SidebarContent = ({ className, ...props }: ComponentProps<"div">): ReactElement => (
  <div
    data-slot="sidebar-content"
    className={cn("flex min-h-0 flex-1 flex-col gap-0 overflow-auto", className)}
    {...props}
  />
);

const SidebarFooter = ({ className, ...props }: ComponentProps<"div">): ReactElement => (
  <div data-slot="sidebar-footer" className={cn("flex flex-col gap-2 p-2", className)} {...props} />
);

const SidebarIdentity = ({
  media,
  children,
}: {
  media: ReactNode;
  children: ReactNode;
}): ReactElement => (
  <div
    data-slot="sidebar-identity"
    className="flex items-center gap-2 p-2 text-sm group-data-[state=collapsed]:p-0"
  >
    {media}
    <div className="min-w-0 flex-1 group-data-[state=collapsed]:sr-only">{children}</div>
  </div>
);

const SidebarGroup = ({ className, ...props }: ComponentProps<"div">): ReactElement => (
  <div
    data-slot="sidebar-group"
    className={cn("relative flex w-full min-w-0 flex-col p-2", className)}
    {...props}
  />
);

const SidebarGroupContent = ({ className, ...props }: ComponentProps<"div">): ReactElement => (
  <div data-slot="sidebar-group-content" className={cn("w-full text-sm", className)} {...props} />
);

const SidebarMenu = ({ className, ...props }: ComponentProps<"ul">): ReactElement => (
  <ul
    data-slot="sidebar-menu"
    className={cn("flex w-full min-w-0 flex-col gap-0", className)}
    {...props}
  />
);

const SidebarMenuItem = ({ className, ...props }: ComponentProps<"li">): ReactElement => (
  <li
    data-slot="sidebar-menu-item"
    className={cn("group/menu-item relative", className)}
    {...props}
  />
);

// 選択中の見た目は、リンクが付ける aria-current="page" で表す。
const sidebarMenuButtonClassName =
  "peer/menu-button group/menu-button flex h-8 w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm group-data-[state=collapsed]:size-8 ring-sidebar-ring outline-hidden transition-[width,height,padding] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground aria-disabled:pointer-events-none aria-disabled:opacity-50 aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-medium aria-[current=page]:text-sidebar-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&>span:last-child]:truncate";

const SidebarMenuButton = ({
  render,
  tooltip,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof TooltipTrigger>, "className" | "disabled"> & {
  className?: string;
  tooltip: string;
}): ReactElement => {
  const { isMobile, isOpen, setIsOpenMobile } = useSidebar();
  const closeMobileSheet = (): void => {
    // 遷移しても AppShell は残るので、押したらシートを閉じる。
    if (isMobile) {
      setIsOpenMobile(false);
    }
  };
  return (
    <Tooltip disabled={isMobile || isOpen}>
      <TooltipTrigger
        {...mergeProps<typeof TooltipTrigger>(
          { className: cn(sidebarMenuButtonClassName, className), onClick: closeMobileSheet },
          props,
        )}
        data-slot="sidebar-menu-button"
        render={render}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="right" aria-hidden>
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
};

export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarIdentity,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
};
