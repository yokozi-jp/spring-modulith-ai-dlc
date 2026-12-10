/* @vitest-environment jsdom */

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";

import type { DataTableColumn } from "./data-table";
import { DataTable } from "./data-table";

interface Row {
  id: string;
  name: string;
}

const columns: DataTableColumn<Row>[] = [
  { id: "name", header: "Name", renderCell: (row) => row.name },
];

const labels = {
  pagination: "Pagination",
  firstPage: "First page",
  previousPage: "Previous page",
  nextPage: "Next page",
  lastPage: "Last page",
  pageStatus: (page: number, pageCount: number) => `Page ${page} of ${pageCount}`,
};

const limit = 2;

const rowsOf = (count: number): Row[] =>
  [...Array.from({ length: count }).keys()].map((index) => ({
    id: `r${index + 1}`,
    name: `Row ${index + 1}`,
  }));

// サーバーの代わりに、page と limit で全件から切り出して渡す。
const ServerPagedTable = ({
  totalItems,
  initialPage = 1,
}: {
  totalItems: number;
  initialPage?: number;
}): ReactElement => {
  const [page, setPage] = useState(initialPage);
  return (
    <DataTable
      columns={columns}
      data={rowsOf(totalItems).slice((page - 1) * limit, page * limit)}
      getRowId={(row) => row.id}
      page={page}
      limit={limit}
      totalItems={totalItems}
      onPageChange={setPage}
      labels={labels}
    />
  );
};

// 描画のたびに新しい renderCell を作る列。
const inputColumns = (placeholder: string): DataTableColumn<Row>[] => [
  {
    id: "name",
    header: "Name",
    renderCell: (row) => <input aria-label={row.name} placeholder={placeholder} />,
  },
];

const bodyCells = (): string[] =>
  within(screen.getAllByRole("rowgroup")[1] ?? document.body)
    .queryAllByRole("cell")
    .map((cell) => cell.textContent);

const button = (name: string): HTMLElement => screen.getByRole("button", { name });

describe("DataTable", () => {
  it("受け取ったページの行と、総件数から数えたページの位置を出す", () => {
    render(<ServerPagedTable totalItems={5} />);

    expect(screen.getByRole("columnheader", { name: "Name" })).toBeTruthy();
    expect(bodyCells()).toStrictEqual(["Row 1", "Row 2"]);
    const pagination = screen.getByRole("navigation", { name: "Pagination" });
    expect(within(pagination).getByText("Page 1 of 3")).toBeTruthy();
  });

  it("最初のページでは、最初と前のページへのボタンを押せない", () => {
    render(<ServerPagedTable totalItems={5} />);

    expect(button("First page")).toHaveProperty("disabled", true);
    expect(button("Previous page")).toHaveProperty("disabled", true);
    expect(button("Next page")).toHaveProperty("disabled", false);
  });

  it("次と最後のボタンで page を進め、最後のページでは次と最後のページへのボタンを押せない", async () => {
    const user = userEvent.setup();
    render(<ServerPagedTable totalItems={5} />);

    await user.click(button("Next page"));
    expect(bodyCells()).toStrictEqual(["Row 3", "Row 4"]);
    await user.click(button("Last page"));

    expect(bodyCells()).toStrictEqual(["Row 5"]);
    expect(screen.getByText("Page 3 of 3")).toBeTruthy();
    expect(button("Next page")).toHaveProperty("disabled", true);
    expect(button("Last page")).toHaveProperty("disabled", true);
  });

  it("前と最初のボタンで page を戻す", async () => {
    const user = userEvent.setup();
    render(<ServerPagedTable totalItems={5} initialPage={3} />);

    await user.click(button("Previous page"));
    expect(bodyCells()).toStrictEqual(["Row 3", "Row 4"]);
    await user.click(button("First page"));

    expect(bodyCells()).toStrictEqual(["Row 1", "Row 2"]);
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
  });

  it("最後のページより後ろの page は行を出さず、最後のページへ戻れる", async () => {
    const user = userEvent.setup();
    render(<ServerPagedTable totalItems={5} initialPage={9} />);
    expect(bodyCells()).toStrictEqual([]);
    expect(screen.getByText("Page 9 of 3")).toBeTruthy();

    await user.click(button("Last page"));

    expect(bodyCells()).toStrictEqual(["Row 5"]);
  });

  it("0 件のときは 1 ページとして数え、どのボタンも押せない", () => {
    render(<ServerPagedTable totalItems={0} />);

    expect(screen.getByText("Page 1 of 1")).toBeTruthy();
    expect(
      ["First page", "Previous page", "Next page", "Last page"].map(
        (name) => button(name).getAttribute("disabled") !== null,
      ),
    ).toStrictEqual([true, true, true, true]);
  });

  it("列を作り直して描画し直しても、cell の中の入力の focus と値を保つ", async () => {
    const user = userEvent.setup();
    const props = {
      data: rowsOf(1),
      getRowId: (row: Row) => row.id,
      page: 1,
      limit,
      totalItems: 1,
      onPageChange: (): void => {
        // ページは移らない。
      },
      labels,
    };
    const { rerender } = render(<DataTable columns={inputColumns("before")} {...props} />);
    await user.click(screen.getByRole("textbox", { name: "Row 1" }));
    await user.keyboard("ab");

    rerender(<DataTable columns={inputColumns("after")} {...props} />);
    await user.keyboard("c");

    expect(screen.getByRole("textbox", { name: "Row 1" })).toHaveProperty("value", "abc");
  });
});
