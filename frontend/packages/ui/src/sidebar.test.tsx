/* @vitest-environment jsdom */

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "./sidebar";

const silence = (): void => {
  // React が描画の例外を console.error へ出すのを止める。
};

const stubScreenWidth = (isMobile: boolean): void => {
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), { matches: isMobile, media }),
  );
};

const Layout = (): ReactElement => (
  <SidebarProvider>
    <Sidebar mobileTitle="Menu" mobileDescription="Choose where to go.">
      <SidebarMenuButton render={<a href="#members" aria-label="Members" />}>
        Members
      </SidebarMenuButton>
    </Sidebar>
    <SidebarTrigger aria-label="Toggle the menu" />
  </SidebarProvider>
);

describe("Sidebar", () => {
  it("上部、メニュー、下部と、本文の領域を組む", () => {
    stubScreenWidth(false);
    const view = render(
      <SidebarProvider>
        <Sidebar variant="inset" mobileTitle="Menu" mobileDescription="Choose where to go.">
          <SidebarHeader>Tenant</SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton size="lg">Members</SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>User</SidebarFooter>
        </Sidebar>
        <SidebarInset>Body</SidebarInset>
      </SidebarProvider>,
    );

    const ui = within(view.container);

    expect(ui.getByRole("list").textContent).toBe("Members");
    expect(ui.getByText("Tenant").dataset.slot).toBe("sidebar-header");
    expect(ui.getByText("User").dataset.slot).toBe("sidebar-footer");
    expect(ui.getByText("Body").dataset.slot).toBe("sidebar-inset");
  });

  it("広い画面では、開閉ボタンで開いた状態と閉じた状態を切り替える", async () => {
    stubScreenWidth(false);
    const user = userEvent.setup();
    const { container } = render(<Layout />);
    const ui = within(container);
    const sidebar = container.querySelector<HTMLElement>('[data-slot="sidebar"]');

    expect(sidebar?.dataset.state).toBe("expanded");

    await user.click(ui.getByRole("button", { name: "Toggle the menu" }));

    expect(sidebar?.dataset.state).toBe("collapsed");

    await user.click(ui.getByRole("button", { name: "Toggle the menu" }));

    expect(sidebar?.dataset.state).toBe("expanded");
  });

  it("狭い画面では、開閉ボタンを押すまでメニューを出さず、押すとダイアログで出す", async () => {
    stubScreenWidth(true);
    const user = userEvent.setup();
    const view = render(<Layout />);

    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(within(view.container).getByRole("button", { name: "Toggle the menu" }));

    const dialog = await screen.findByRole("dialog", { name: "Menu" });

    expect(dialog.textContent).toContain("Members");
    expect(dialog.textContent).toContain("Choose where to go.");
    view.unmount();
  });

  it("メニューのボタンは、渡した要素（リンク）として描画する", () => {
    stubScreenWidth(false);
    const view = render(<Layout />);

    expect(within(view.container).getByRole("link", { name: "Members" }).getAttribute("href")).toBe(
      "#members",
    );
  });

  it("SidebarProvider の外では開閉ボタンを使えない", () => {
    vi.spyOn(console, "error").mockImplementation(silence);

    expect(() => render(<SidebarTrigger aria-label="Toggle the menu" />)).toThrow(
      "SidebarProvider",
    );
  });
});
