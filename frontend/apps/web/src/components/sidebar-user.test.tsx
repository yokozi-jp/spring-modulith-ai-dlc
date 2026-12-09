/* @vitest-environment jsdom */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { SidebarUser } from "./sidebar-user";

describe("サイドバーのログイン中の利用者", () => {
  it("名前とメールアドレスを出し、アイコンに名前の先頭の 1 文字を出す", () => {
    render(<SidebarUser name="yamada taro" email="yamada@example.test" />);

    expect(screen.getByText("yamada taro")).toBeTruthy();
    expect(screen.getByText("yamada@example.test")).toBeTruthy();
    expect(screen.getByText("Y")).toBeTruthy();
  });

  it("名前の先頭がサロゲートペアの文字でも、1 文字を出す", () => {
    render(<SidebarUser name="𠮷野" email={undefined} />);

    expect(screen.getByText("𠮷")).toBeTruthy();
  });

  it("名前が無いときは、メールアドレスの先頭の 1 文字を出す", () => {
    render(<SidebarUser name={undefined} email="taro@example.test" />);

    expect(screen.getByText("T")).toBeTruthy();
  });
});
