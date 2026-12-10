import { Button } from "@frontend/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@frontend/ui/table";
import type { PaginationState, RowData, Updater } from "@tanstack/react-table";
import {
  functionalUpdate,
  rowPaginationFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from "lucide-react";
import type { ReactElement, ReactNode } from "react";

// ページングだけを登録する。並べ替えや絞り込みは、使う画面ができたときに足す。
const dataTableFeatures = tableFeatures({ rowPaginationFeature });

// 列は TanStack Table に渡さない。TanStack Table の FlexRender は cell の関数を component として描画するので、
// 描画のたびに作り直した関数では cell の中身が作り直され、選んでいた入力の focus が外れる。
// TanStack Table にはページングと行だけを任せ、cell は renderCell を関数として呼ぶ。
const noColumns: readonly [] = [];

/** DataTable の列。renderCell は component ではなく、行ごとに呼ぶ関数である。 */
interface DataTableColumn<TData> {
  id: string;
  header: string;
  renderCell: (row: TData) => ReactNode;
}

/** ページ送りの文言。文言は packages/ui に持てないので、呼び出し側が catalog から渡す。 */
interface DataTableLabels {
  /** ページ送りの領域の名前。 */
  pagination: string;
  firstPage: string;
  previousPage: string;
  nextPage: string;
  lastPage: string;
  /** 「Page 2 of 5」の文言。page は 1 から数え、pageCount は 1 以上である。 */
  pageStatus: (page: number, pageCount: number) => string;
}

/**
 * サーバーが切り出した 1 ページを並べ、最初、前、次、最後のページへ移るボタンを付けるテーブル（ADR-155）。
 *
 * page は API と同じく 1 から数え、TanStack Table の pageIndex との変換はここだけで行う。
 * ページの移動は onPageChange で呼び出し側へ返し、page はこの部品の中に持たない。
 */
const DataTable = <TData extends RowData>({
  columns,
  data,
  getRowId,
  page,
  limit,
  totalItems,
  onPageChange,
  labels,
}: {
  columns: readonly DataTableColumn<TData>[];
  data: readonly TData[];
  getRowId: (row: TData) => string;
  page: number;
  limit: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  labels: DataTableLabels;
}): ReactElement => {
  const pagination: PaginationState = { pageIndex: page - 1, pageSize: limit };
  const table = useTable({
    features: dataTableFeatures,
    columns: noColumns,
    data,
    getRowId,
    manualPagination: true,
    rowCount: totalItems,
    state: { pagination },
    onPaginationChange: (updater: Updater<PaginationState>) => {
      onPageChange(functionalUpdate(updater, pagination).pageIndex + 1);
    },
  });
  // 0 件でも「1 / 1 ページ」と出す。
  const pageCount = Math.max(table.getPageCount(), 1);

  return (
    <div data-slot="data-table" className="flex flex-col gap-4">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column.id} scope="col">
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {columns.map((column) => (
                <TableCell key={column.id}>{column.renderCell(row.original)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <nav aria-label={labels.pagination} className="flex items-center justify-end gap-2">
        <span className="text-sm text-muted-foreground">{labels.pageStatus(page, pageCount)}</span>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={labels.firstPage}
          disabled={!table.getCanPreviousPage()}
          onClick={() => {
            table.firstPage();
          }}
        >
          <ChevronsLeftIcon aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={labels.previousPage}
          disabled={!table.getCanPreviousPage()}
          onClick={() => {
            table.previousPage();
          }}
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={labels.nextPage}
          disabled={!table.getCanNextPage()}
          onClick={() => {
            table.nextPage();
          }}
        >
          <ChevronRightIcon aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={labels.lastPage}
          // 最後のページより後ろ（最後の行を外した後など）からも、最後のページへ戻れるようにする。
          disabled={page === pageCount}
          onClick={() => {
            table.lastPage();
          }}
        >
          <ChevronsRightIcon aria-hidden="true" />
        </Button>
      </nav>
    </div>
  );
};

export { DataTable };
export type { DataTableColumn };
