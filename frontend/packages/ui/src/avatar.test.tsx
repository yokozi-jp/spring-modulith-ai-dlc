/* @vitest-environment jsdom */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { Avatar, AvatarFallback } from "./avatar";

describe("Avatar", () => {
  it("画像が無いとき、フォールバックの文字を出す", () => {
    render(
      <Avatar>
        <AvatarFallback>T</AvatarFallback>
      </Avatar>,
    );

    expect(screen.getByText("T")).toBeTruthy();
  });
});
