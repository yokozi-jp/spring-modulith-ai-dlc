import { createContext, useContext, useSyncExternalStore } from "react";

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

export const useIsMobile = (): boolean => useSyncExternalStore(subscribeToMobile, isMobileNow);

export interface SidebarContextProps {
  isOpen: boolean;
  isMobile: boolean;
  isOpenMobile: boolean;
  setIsOpenMobile: (isOpen: boolean) => void;
  toggleSidebar: () => void;
}

export const SidebarContext = createContext<SidebarContextProps | undefined>(undefined);

export const useSidebar = (): SidebarContextProps => {
  const context = useContext(SidebarContext);
  if (context === undefined) {
    throw new Error("useSidebar must be used within a SidebarProvider.");
  }
  return context;
};
