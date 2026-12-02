import type { Dispatch, SetStateAction } from "react";
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";

const useHarness = (): [number, Dispatch<SetStateAction<number>>] => {
  const [value, setValue] = useState(0);
  return [value, setValue];
};

describe("注文", () => {
  it("テストの補助の Hook で React を使う", () => {
    expect(useHarness).toBeTypeOf("function");
  });
});
