import { describe, expect, it } from "vite-plus/test";

describe("snapshot の matcher", () => {
  it("snapshot で値を比べる", async () => {
    expect(1).toMatchSnapshot();
    expect(1).toMatchInlineSnapshot();
    expect(() => 1).toThrowErrorMatchingSnapshot();
    expect(() => 1).toThrowErrorMatchingInlineSnapshot();
    await expect(1).toMatchFileSnapshot("total.txt");
    await expect(Promise.resolve(1)).resolves.toMatchSnapshot();
    await expect(Promise.reject(new Error("x"))).rejects.toThrowErrorMatchingInlineSnapshot();
    expect(1).not.toMatchSnapshot();
  });

  it("値を直接比べる", () => {
    expect(1).toStrictEqual(1);
  });
});
