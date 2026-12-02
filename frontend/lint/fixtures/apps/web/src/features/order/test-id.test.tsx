import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

describe("test id の検索", () => {
  it("test id で要素を探す", () => {
    render(<p data-testid="total">1</p>);
    expect(screen.getByTestId("total")).toHaveTextContent("1");
    expect(within(screen.getByRole("paragraph")).queryAllByTestId("total")).toHaveLength(0);
  });
});
