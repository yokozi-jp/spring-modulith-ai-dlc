import type { ReactElement } from "react";

export const RawElements = ({ label }: { label: string }): ReactElement => (
  <form>
    <input type="hidden" name="token" />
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
