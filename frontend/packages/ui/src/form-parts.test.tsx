import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { Badge } from "./badge";
import { Card, CardContent } from "./card";
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from "./field";
import { Input } from "./input";
import { Label } from "./label";
import { NativeSelect, NativeSelectOption } from "./native-select";
import { Separator } from "./separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";

describe("入力欄の部品", () => {
  it("Input と Label は、ネイティブの要素に属性をそのまま渡す", () => {
    const markup = renderToStaticMarkup(
      <>
        <Label htmlFor="name">名前</Label>
        <Input id="name" type="email" aria-invalid />
      </>,
    );

    expect(markup).toContain("<label");
    expect(markup).toContain('for="name"');
    expect(markup).toContain('type="email"');
    expect(markup).toContain('aria-invalid="true"');
  });

  it("Field は、ラベルと誤りを束ね、誤りがないときは誤りを描画しない", () => {
    const withError = renderToStaticMarkup(
      <Field data-invalid>
        <FieldLabel htmlFor="name">名前</FieldLabel>
        <FieldError id="name-error">必須です</FieldError>
      </Field>,
    );
    const withoutError = renderToStaticMarkup(<FieldError id="name-error">{undefined}</FieldError>);

    expect(withError).toContain('role="alert"');
    expect(withError).toContain('id="name-error"');
    expect(withoutError).toBe("");
  });

  it("NativeSelect は、ネイティブの select と option を描画し、属性を select に渡す", () => {
    const markup = renderToStaticMarkup(
      <NativeSelect aria-label="役割" size="sm" defaultValue="b">
        <NativeSelectOption value="a">A</NativeSelectOption>
        <NativeSelectOption value="b">B</NativeSelectOption>
      </NativeSelect>,
    );

    expect(markup).toContain('<select data-slot="native-select" data-size="sm"');
    expect(markup).toContain('aria-label="役割"');
  });

  it("FieldSet と FieldLegend は、ネイティブの fieldset と legend を描画する", () => {
    const markup = renderToStaticMarkup(
      <FieldSet>
        <FieldLegend variant="label">明細</FieldLegend>
      </FieldSet>,
    );

    expect(markup).toContain("<fieldset");
    expect(markup).toContain('<legend data-slot="field-legend" data-variant="label"');
  });
});

describe("表示の部品", () => {
  it("Table は、ネイティブの表の要素と scope を保つ", () => {
    const markup = renderToStaticMarkup(
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">列</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>値</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );

    expect(markup).toContain("<table");
    expect(markup).toContain('<th data-slot="table-head"');
    expect(markup).toContain('scope="col"');
    expect(markup).toContain(">値</td>");
  });

  it("Card と Badge は、子を描画する", () => {
    const markup = renderToStaticMarkup(
      <Card>
        <CardContent>
          <Badge variant="secondary">状態</Badge>
        </CardContent>
      </Card>,
    );

    expect(markup).toContain(">状態</span>");
  });

  it("Separator は、区切りの role と、既定で横、指定すれば縦の向きを持つ", () => {
    const horizontal = renderToStaticMarkup(<Separator />);
    const vertical = renderToStaticMarkup(<Separator orientation="vertical" />);

    expect(horizontal).toMatch(/role="separator"[^>]*aria-orientation="horizontal"/u);
    expect(vertical).toMatch(/role="separator"[^>]*aria-orientation="vertical"/u);
  });
});
