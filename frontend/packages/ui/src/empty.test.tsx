import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "./empty";

describe("Empty", () => {
  it("見出しの階層を level で選び、既定は h2 にする", () => {
    expect(renderToStaticMarkup(<EmptyTitle>Title</EmptyTitle>)).toContain("<h2");
    expect(renderToStaticMarkup(<EmptyTitle level={1}>Title</EmptyTitle>)).toContain("<h1");
  });

  it("見出し、説明、操作を部品の slot で組む", () => {
    const markup = renderToStaticMarkup(
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Title</EmptyTitle>
          <EmptyDescription>Description</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>Action</EmptyContent>
      </Empty>,
    );

    for (const slot of [
      "empty",
      "empty-header",
      "empty-title",
      "empty-description",
      "empty-content",
    ]) {
      expect(markup).toContain(`data-slot="${slot}"`);
    }
  });
});
