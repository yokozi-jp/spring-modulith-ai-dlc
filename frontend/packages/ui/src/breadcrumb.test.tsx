import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "./breadcrumb";

describe("Breadcrumb", () => {
  it("呼び出し側の名前の nav に、上位の画面のリンクと、リンクでない現在の画面を順に並べる", () => {
    const markup = renderToStaticMarkup(
      <Breadcrumb aria-label="現在位置">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink href="/items">品目</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>品目の詳細</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>,
    );

    expect(markup).toMatch(/^<nav [^>]*aria-label="現在位置"[^>]*><ol/u);
    expect(markup).toMatch(/<a [^>]*href="\/items"[^>]*>品目<\/a>/u);
    expect(markup).toMatch(/<span [^>]*aria-current="page"[^>]*>品目の詳細<\/span>/u);
    expect(markup).not.toContain('role="link"');
  });

  it("区切りは支援技術から隠し、子がなければ矢印を、子があれば子を出す", () => {
    const withIcon = renderToStaticMarkup(<BreadcrumbSeparator />);
    const withChild = renderToStaticMarkup(<BreadcrumbSeparator>/</BreadcrumbSeparator>);

    expect(withIcon).toMatch(/^<li [^>]*role="presentation" aria-hidden="true"[^>]*><svg/u);
    expect(withChild).toMatch(/>\/<\/li>$/u);
  });
});
