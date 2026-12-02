import { describe, expect, it } from "vite-plus/test";

describe("snapshot の matcher", () => {
  it("snapshot で値を比べる", async () => {
    expect(1).toMatchSnapshot();
    expect(1).toMatchInlineSnapshot(`1`);
    expect(() => 1).toThrowErrorMatchingSnapshot();
    expect(() => 1).toThrowErrorMatchingInlineSnapshot();
    await expect(1).toMatchFileSnapshot("total.txt");
    await expect(Promise.resolve(1)).resolves.toMatchSnapshot();
    await expect(Promise.reject(new Error("x"))).rejects.toThrowErrorMatchingInlineSnapshot();
    expect(1).not.toMatchSnapshot();
    await expect(Promise.resolve(1)).resolves.not.toMatchSnapshot();
    await expect(Promise.reject(new Error("x"))).rejects.not.toMatchInlineSnapshot();
    expect.soft(1).toMatchSnapshot();
    expect.soft(1).not.toMatchInlineSnapshot();
  });

  it("値を直接比べる", () => {
    expect(1).toStrictEqual(1);
  });
});
