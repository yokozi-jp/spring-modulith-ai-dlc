/* @vitest-environment jsdom */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { describe, expect, it } from "vite-plus/test";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "./dropdown-menu";

const Menu = (): ReactElement => (
  <DropdownMenu>
    <DropdownMenuTrigger>Account</DropdownMenuTrigger>
    <DropdownMenuContent>
      <DropdownMenuGroup>
        <DropdownMenuLabel>Taro</DropdownMenuLabel>
        <DropdownMenuItem>Log out</DropdownMenuItem>
      </DropdownMenuGroup>
    </DropdownMenuContent>
  </DropdownMenu>
);

describe("DropdownMenu", () => {
  it("ボタンを押すと、見出しで名前の付いた組に項目を並べたメニューを開き、項目を押すと閉じる", async () => {
    const user = userEvent.setup();
    render(<Menu />);

    expect(screen.queryByRole("menu")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Account" }));
    const group = await screen.findByRole("group", { name: "Taro" });

    expect(screen.getByRole("menu").contains(group)).toBe(true);

    await user.click(screen.getByRole("menuitem", { name: "Log out" }));

    await expect.poll(() => screen.queryByRole("menu")).toBeNull();
  });

  it("キーボードの Enter で開いて最初の項目へフォーカスを移し、Escape で閉じてボタンへ戻す", async () => {
    const user = userEvent.setup();
    render(<Menu />);
    const trigger = screen.getByRole("button", { name: "Account" });

    await user.tab();
    await user.keyboard("{Enter}");

    const item = await screen.findByRole("menuitem", { name: "Log out" });

    await expect.poll(() => item.matches(":focus")).toBe(true);

    await user.keyboard("{Escape}");

    await expect.poll(() => screen.queryByRole("menu")).toBeNull();
    expect(trigger.matches(":focus")).toBe(true);
  });
});
