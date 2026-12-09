import type { Meta, StoryObj } from "@storybook/react-vite";
import { UsersIcon } from "lucide-react";

import { Avatar, AvatarFallback } from "./avatar";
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

const meta = {
  component: Sidebar,
  parameters: { layout: "fullscreen" },
  args: { children: "", label: "Menu", mobileDescription: "Choose where to go." },
  render: (args) => (
    <SidebarProvider>
      <Sidebar label={args.label} mobileDescription={args.mobileDescription}>
        <SidebarHeader>Header</SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton aria-current="page">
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
              <SidebarMenuButton size="lg">
                <Avatar>
                  <AvatarFallback>U</AvatarFallback>
                </Avatar>
                <span>User</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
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
  ),
} satisfies Meta<typeof Sidebar>;
export default meta;

export const Default: StoryObj<typeof meta> = {};
