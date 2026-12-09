import type { Meta, StoryObj } from "@storybook/react-vite";
import { UsersIcon } from "lucide-react";
import type { ComponentProps, ReactElement } from "react";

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
  SidebarRail,
  SidebarTrigger,
} from "./sidebar";

const renderLayout = (
  { label, mobileDescription }: ComponentProps<typeof Sidebar>,
  defaultOpen: boolean,
): ReactElement => (
  <SidebarProvider defaultOpen={defaultOpen}>
    <Sidebar label={label} mobileDescription={mobileDescription}>
      {/* 閉じたアイコンの帯では、文字を sr-only にして読み上げだけに残す。 */}
      <SidebarHeader>
        <span className="group-data-[state=collapsed]:sr-only">Header</span>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton aria-current="page" tooltip="Members">
                  <UsersIcon />
                  <span>Members</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <span className="group-data-[state=collapsed]:sr-only">Footer</span>
      </SidebarFooter>
      <SidebarRail aria-label="Toggle the menu width" />
    </Sidebar>
    <SidebarInset>
      <header className="flex items-center gap-2 border-b px-4 py-2">
        <SidebarTrigger aria-label="Toggle the menu" />
        <p className="font-semibold">Header</p>
      </header>
      <main className="flex-1 p-4">Content</main>
      <footer className="border-t px-4 py-3 text-center text-xs text-muted-foreground">
        Footer
      </footer>
    </SidebarInset>
  </SidebarProvider>
);

const meta = {
  component: Sidebar,
  parameters: { layout: "fullscreen" },
  args: { children: "", label: "Menu", mobileDescription: "Choose where to go." },
  render: (args) => renderLayout(args, true),
} satisfies Meta<typeof Sidebar>;
export default meta;

export const Default: StoryObj<typeof meta> = {};

// 閉じた状態。アイコンだけの帯が残る。
export const IconStrip: StoryObj<typeof meta> = {
  render: (args) => renderLayout(args, false),
};

// 狭い画面では帯を出さず、開閉ボタンでシートを開く。
export const Mobile: StoryObj<typeof meta> = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
};
