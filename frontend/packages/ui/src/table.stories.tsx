import type { Meta, StoryObj } from "@storybook/react-vite";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";

const meta = { component: Table } satisfies Meta<typeof Table>;
export default meta;

export const Default: StoryObj<typeof meta> = {
  render: () => (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>利用者</TableHead>
          <TableHead>役割</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell>山田 太郎</TableCell>
          <TableCell>管理者</TableCell>
        </TableRow>
        <TableRow>
          <TableCell>佐藤 花子</TableCell>
          <TableCell>メンバー</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  ),
};
