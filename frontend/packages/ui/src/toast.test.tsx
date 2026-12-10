/* @vitest-environment jsdom */

import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { Toaster, toast } from "./toast";

describe("Toaster", () => {
  it("呼び出し側が渡した名前で通知の領域と閉じるボタンを出し、閉じるボタンで通知を閉じる", async () => {
    const user = userEvent.setup();
    render(<Toaster label="通知" closeLabel="通知を閉じる" />);

    act(() => {
      toast.add({ title: "保存しました", description: "一覧に戻ります。", type: "success" });
    });

    const notice = within(screen.getByRole("region", { name: "通知" })).getByRole("dialog", {
      name: "保存しました",
    });
    expect(notice.textContent).toContain("一覧に戻ります。");
    // 閉じるボタンは、通知の領域にポインタか focus がある間だけ読み上げの対象になる（Base UI）。
    await user.hover(notice);
    await user.click(within(notice).getByRole("button", { name: "通知を閉じる" }));
    await expect.poll(() => screen.queryByRole("dialog", { name: "保存しました" })).toBeNull();
  });

  it("優先度の高い通知は、見出しと説明を割り込んで読み上げ、見える通知に見出し、説明、閉じるボタンを出す", () => {
    render(<Toaster label="通知" closeLabel="通知を閉じる" />);

    act(() => {
      toast.add({
        title: "保存できませんでした",
        description: "もう一度お試しください。",
        type: "error",
        priority: "high",
      });
    });

    // Base UI は、領域に focus がない間、読み上げを領域の外の見えない role="alert" の写しに任せ、見える通知を aria-hidden にする。
    const announcement = screen.getByRole("alert");
    expect(within(announcement).getByText("保存できませんでした")).toBeTruthy();
    expect(within(announcement).getByText("もう一度お試しください。")).toBeTruthy();
    // aria-hidden の中では aria-labelledby と aria-label から名前が付かないので、見出しと閉じるボタンを別に探す。
    const notice = within(screen.getByRole("region", { name: "通知" })).getByRole("alertdialog", {
      hidden: true,
    });
    expect(
      within(notice).getByRole("heading", { name: "保存できませんでした", hidden: true }),
    ).toBeTruthy();
    expect(within(notice).getByText("もう一度お試しください。")).toBeTruthy();
    expect(within(notice).getByRole("button", { hidden: true }).getAttribute("aria-label")).toBe(
      "通知を閉じる",
    );
  });
});
