import { screen, within } from "@testing-library/react";

/**
 * ルートの Toaster に出た、見える失敗の通知を見出しで探し、説明と閉じるボタンの名前を読む。
 * Base UI は、優先度の高い通知を aria-hidden の alertdialog で描き、読み上げを通知の領域の外の見えない role="alert" の写しに任せる。
 * role="alert" で探すと見えない写しを読むので、通知の領域の中を hidden の要素も含めて探す。
 * aria-hidden の中では aria-labelledby と aria-label から名前が付かないので、通知は見出しの heading から探し、閉じるボタンは aria-label を読む。
 */
export const findFailureNotice = async (
  heading: string,
): Promise<{ description: string | null; closeLabel: string | null }> => {
  const region = await screen.findByRole("region", { name: "通知" });
  const title = await within(region).findByRole("heading", { name: heading, hidden: true });
  const notice = within(region)
    .getAllByRole("alertdialog", { hidden: true })
    .find((candidate) => candidate.contains(title));
  if (notice === undefined) {
    throw new Error(`見出し「${heading}」は失敗の通知の中にない。`);
  }
  return {
    description: within(notice).getByRole("paragraph", { hidden: true }).textContent,
    closeLabel: within(notice).getByRole("button", { hidden: true }).getAttribute("aria-label"),
  };
};
