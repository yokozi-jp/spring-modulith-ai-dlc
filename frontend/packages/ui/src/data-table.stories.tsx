import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactElement } from "react";
import { useState } from "react";

import type { DataTableColumn } from "./data-table";
import { DataTable } from "./data-table";

interface Member {
  id: string;
  name: string;
  role: string;
}

const members: Member[] = [...Array.from({ length: 23 }).keys()].map((index) => ({
  id: `m${index + 1}`,
  name: `利用者 ${index + 1}`,
  role: index % 4 === 0 ? "管理者" : "メンバー",
}));

const columns: DataTableColumn<Member>[] = [
  { id: "name", header: "利用者", renderCell: (member) => member.name },
  { id: "role", header: "役割", renderCell: (member) => member.role },
];

const limit = 5;

// サーバーの代わりに、page と limit で全件から切り出して渡す。
const PagedMembers = (): ReactElement => {
  const [page, setPage] = useState(1);
  return (
    <DataTable
      columns={columns}
      data={members.slice((page - 1) * limit, page * limit)}
      getRowId={(member) => member.id}
      page={page}
      limit={limit}
      totalItems={members.length}
      onPageChange={setPage}
      labels={{
        pagination: "ページ送り",
        firstPage: "最初のページ",
        previousPage: "前のページ",
        nextPage: "次のページ",
        lastPage: "最後のページ",
        pageStatus: (current, pageCount) => `${current} / ${pageCount} ページ`,
      }}
    />
  );
};

const meta = { component: PagedMembers } satisfies Meta<typeof PagedMembers>;
export default meta;

export const Default: StoryObj<typeof meta> = {};
