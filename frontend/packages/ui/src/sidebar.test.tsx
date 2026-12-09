/* @vitest-environment jsdom */

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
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
    <Sidebar label="Menu" mobileDescription="Choose where to go.">
      <SidebarHeader>Tenant</SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton render={<a href="#members" aria-label="Members" />}>
                  Members
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger render={(props) => <SidebarMenuButton size="lg" {...props} />}>
                User
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem>Log out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
    <SidebarInset>
      <SidebarTrigger aria-label="Toggle the menu" />
      Body
    </SidebarInset>
  </SidebarProvider>
);

describe("Sidebar", () => {
  it("広い画面では、上部、メニュー、下部を名前つきの補足の領域に出し、メニューのリンクをリンクとして描画する", () => {
    stubScreenWidth(false);
    render(<Layout />);
    const sidebar = screen.getByRole("complementary", { name: "Menu" });

    expect(within(sidebar).getByText("Tenant")).toBeTruthy();
    expect(within(sidebar).getByText("User")).toBeTruthy();
    expect(within(sidebar).getByRole("link", { name: "Members" }).getAttribute("href")).toBe(
      "#members",
    );
  });

  it("広い画面では、開閉ボタンで開閉を切り替え、閉じたあいだは中へフォーカスを届けない", async () => {
    stubScreenWidth(false);
    const user = userEvent.setup();
    render(<Layout />);
    const toggle = screen.getByRole("button", { name: "Toggle the menu" });
    const sidebar = screen.getByRole("complementary", { name: "Menu" });

    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(sidebar.hasAttribute("inert")).toBeFalsy();

    await user.click(toggle);

    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(sidebar.hasAttribute("inert")).toBe(true);
  });

  it("狭い画面では、開閉ボタンを押すまでメニューを出さず、押すとダイアログで出し、メニューを押すと閉じる", async () => {
    stubScreenWidth(true);
    const user = userEvent.setup();
    render(<Layout />);

    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Toggle the menu" }));
    const dialog = await screen.findByRole("dialog", { name: "Menu" });

    expect(dialog.textContent).toContain("Choose where to go.");

    await user.click(within(dialog).getByRole("link", { name: "Members" }));

    await expect.poll(() => screen.queryByRole("dialog")).toBeNull();
  });

  it("狭い画面では、シートの中でメニューを開くボタンを押しても、シートを閉じずにメニューを開く", async () => {
    stubScreenWidth(true);
    const user = userEvent.setup();
    render(<Layout />);

    await user.click(screen.getByRole("button", { name: "Toggle the menu" }));
    const dialog = await screen.findByRole("dialog", { name: "Menu" });
    await user.click(within(dialog).getByRole("button", { name: "User" }));

    await expect(screen.findByRole("menuitem", { name: "Log out" })).resolves.toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Menu" })).toBe(dialog);
  });

  it("狭い画面では、シートを閉じても中の要素を破棄せず、開き直すと同じ要素が見える", async () => {
    stubScreenWidth(true);
    const user = userEvent.setup();
    render(<Layout />);

    await user.click(screen.getByRole("button", { name: "Toggle the menu" }));
    const userButton = within(await screen.findByRole("dialog", { name: "Menu" })).getByRole(
      "button",
      { name: "User" },
    );
    await user.keyboard("{Escape}");
    await expect.poll(() => screen.queryByRole("dialog")).toBeNull();

    expect(userButton.isConnected).toBe(true);

    await user.click(screen.getByRole("button", { name: "Toggle the menu" }));
    expect(
      within(await screen.findByRole("dialog", { name: "Menu" })).getByRole("button", {
        name: "User",
      }),
    ).toBe(userButton);
  });

  it("SidebarProvider の外で開閉ボタンを使うと、使い方を示すエラーを投げる", () => {
    vi.spyOn(console, "error").mockImplementation(silence);

    expect(() => render(<SidebarTrigger aria-label="Toggle the menu" />)).toThrow(
      "SidebarProvider",
    );
  });
});
