/* @vitest-environment jsdom */

import { isInaccessible, render, screen, within } from "@testing-library/react";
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
  SidebarIdentity,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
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

const Layout = ({ defaultOpen = true }: { defaultOpen?: boolean }): ReactElement => (
  <SidebarProvider defaultOpen={defaultOpen}>
    <Sidebar label="Menu" mobileDescription="Choose where to go.">
      <SidebarHeader>
        <SidebarIdentity media={<span>Logo</span>}>Tenant</SidebarIdentity>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  tooltip="Members tooltip"
                  // 中身のない <a href> を render に渡すと jsx-a11y の control-has-associated-label が報告するので、関数で渡す。
                  render={({ children, ...props }) => (
                    <a {...props} href="#members">
                      {children}
                    </a>
                  )}
                >
                  <span>Members</span>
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
              <DropdownMenuTrigger
                render={(props) => <SidebarMenuButton size="lg" tooltip="User" {...props} />}
              >
                User
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem>Log out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail aria-label="Toggle the menu width" />
    </Sidebar>
    <SidebarInset>
      <SidebarTrigger aria-label="Toggle the menu" />
      Body
    </SidebarInset>
  </SidebarProvider>
);

const expandedOf = (...buttons: HTMLElement[]): (string | null)[] =>
  buttons.map((button) => button.getAttribute("aria-expanded"));

describe("Sidebar", () => {
  it("広い画面では、上部と下部の行のアイコンと文字、メニューを名前つきの補足の領域に出し、メニューのリンクをリンクとして描画する", () => {
    stubScreenWidth(false);
    render(<Layout />);
    const sidebar = screen.getByRole("complementary", { name: "Menu" });

    expect(within(sidebar).getByText("Logo")).toBeTruthy();
    expect(within(sidebar).getByText("Tenant")).toBeTruthy();
    expect(within(sidebar).getByText("User")).toBeTruthy();
    expect(within(sidebar).getByRole("link", { name: "Members" }).getAttribute("href")).toBe(
      "#members",
    );
  });

  it("広い画面では、開閉ボタンで開閉を切り替え、閉じてもメニューのリンクへフォーカスを届ける", async () => {
    stubScreenWidth(false);
    const user = userEvent.setup();
    render(<Layout />);
    const toggle = screen.getByRole("button", { name: "Toggle the menu" });

    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    await user.click(toggle);

    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("complementary", { name: "Menu" }).hasAttribute("inert")).toBeFalsy();

    await user.keyboard("{Shift>}{Tab}{Tab}{/Shift}");

    expect(screen.getByRole("link", { name: "Members" }).matches(":focus")).toBe(true);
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

describe("Sidebar のアイコンの帯", () => {
  it("広い画面では、閉じたアイコンの帯でも、最初の Tab でメニューのリンクへ届き、項目名で読め、読み上げに重ねずに項目名のツールチップを出す", async () => {
    stubScreenWidth(false);
    const user = userEvent.setup();
    render(<Layout defaultOpen={false} />);

    expect(
      screen.getByRole("button", { name: "Toggle the menu" }).getAttribute("aria-expanded"),
    ).toBe("false");

    await user.tab();

    expect(screen.getByRole("link", { name: "Members" }).matches(":focus")).toBe(true);
    expect(isInaccessible(await screen.findByText("Members tooltip"))).toBe(true);
  });

  it("広い画面では、閉じたアイコンの帯で、メニューのリンクにポインタを置くと項目名のツールチップを出す", async () => {
    stubScreenWidth(false);
    const user = userEvent.setup();
    render(<Layout defaultOpen={false} />);

    await user.hover(screen.getByRole("link", { name: "Members" }));

    await expect(screen.findByText("Members tooltip")).resolves.toBeTruthy();
  });

  it("広い画面では、開いているあいだは、メニューのリンクにポインタを置いてもツールチップを出さない", async () => {
    stubScreenWidth(false);
    const user = userEvent.setup();
    render(<Layout />);

    await user.hover(screen.getByRole("link", { name: "Members" }));

    expect(screen.queryByText("Members tooltip")).toBeNull();
  });

  it("広い画面では、縁を押して開閉を切り替え、縁も開閉ボタンと同じく開いているかを伝える", async () => {
    stubScreenWidth(false);
    const user = userEvent.setup();
    render(<Layout />);
    const toggle = screen.getByRole("button", { name: "Toggle the menu" });
    const rail = screen.getByRole("button", { name: "Toggle the menu width" });

    expect(expandedOf(toggle, rail)).toStrictEqual(["true", "true"]);

    await user.click(rail);

    expect(expandedOf(toggle, rail)).toStrictEqual(["false", "false"]);

    await user.click(rail);

    expect(expandedOf(toggle, rail)).toStrictEqual(["true", "true"]);
  });

  it("広い画面では、縁を Tab の順に入れず、メニューのリンクと利用者のボタンの次に開閉ボタンへ進む", async () => {
    stubScreenWidth(false);
    const user = userEvent.setup();
    render(<Layout />);

    await user.tab();
    await user.tab();
    await user.tab();

    expect(screen.getByRole("button", { name: "Toggle the menu" }).matches(":focus")).toBe(true);
  });

  it("狭い画面では、広い画面で閉じた状態のままでも、シートのメニューにツールチップを出さない", async () => {
    stubScreenWidth(true);
    const user = userEvent.setup();
    render(<Layout defaultOpen={false} />);

    await user.click(screen.getByRole("button", { name: "Toggle the menu" }));
    const dialog = await screen.findByRole("dialog", { name: "Menu" });
    await user.hover(within(dialog).getByRole("link", { name: "Members" }));

    expect(screen.queryByText("Members tooltip")).toBeNull();
  });
});
