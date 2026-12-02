import { Button } from "@frontend/ui/button";
import { Input } from "@frontend/ui/input";
import { Label } from "@frontend/ui/label";
import { Table, TableBody, TableCell, TableRow } from "@frontend/ui/table";
import type { ReactElement } from "react";

export const RawElements = ({ label }: { label: string }): ReactElement => (
  <form>
    <input type="hidden" name="token" />
    <input type={"hidden"} name="token2" />
    <Label htmlFor="component">{label}</Label>
    <Input id="component" />
    <Button type="submit">{label}</Button>
    <Table>
      <TableBody>
        <TableRow>
          <TableCell>{label}</TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <label htmlFor="name">{label}</label>
    <input id="name" />
    <select>
      <option value="a">a</option>
    </select>
    <fieldset>
      <legend>{label}</legend>
    </fieldset>
    <table>
      <thead>
        <tr>
          <th scope="col">{label}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>{label}</td>
        </tr>
      </tbody>
    </table>
  </form>
);
