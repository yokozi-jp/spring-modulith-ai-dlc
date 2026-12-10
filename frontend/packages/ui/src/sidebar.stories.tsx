import type { Meta, StoryObj } from "@storybook/react-vite";
import { BuildingIcon, UsersIcon } from "lucide-react";
import type { ComponentProps, ReactElement } from "react";

import { Avatar, AvatarFallback } from "./avatar";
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

const renderLayout = ({
  label,
  mobileDescription,
  defaultOpen,
}: ComponentProps<typeof Sidebar> & { defaultOpen: boolean }): ReactElement => (
  <SidebarProvider defaultOpen={defaultOpen}>
    <Sidebar label={label} mobileDescription={mobileDescription}>
      <SidebarHeader>
        <SidebarIdentity media={<BuildingIcon className="size-8 shrink-0 p-2" />}>
          Header
        </SidebarIdentity>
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
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" tooltip="User">
              <Avatar>
                <AvatarFallback>U</AvatarFallback>
              </Avatar>
              <span>User</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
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
  render: (args) => renderLayout({ ...args, defaultOpen: true }),
} satisfies Meta<typeof Sidebar>;
export default meta;

export const Default: StoryObj<typeof meta> = {};

export const IconStrip: StoryObj<typeof meta> = {
  render: (args) => renderLayout({ ...args, defaultOpen: false }),
};

export const Mobile: StoryObj<typeof meta> = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
};
