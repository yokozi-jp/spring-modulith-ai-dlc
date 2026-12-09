import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@frontend/ui/breadcrumb";
import { Separator } from "@frontend/ui/separator";
import { Link, useMatches } from "@tanstack/react-router";
import type { ParseKeys } from "i18next";
import { Fragment } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

// 画面の名前を持つ route は、staticData の breadcrumb に名前の message key を書く（docs/frontend/routing-and-state.md）。
declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    breadcrumb?: ParseKeys;
  }
}

// route の木の上から順に、名前を持つ match を 1 項目ずつ並べる。最後の項目が現在の画面である。
export const AppBreadcrumb = (): ReactElement | undefined => {
  const { t } = useTranslation();
  const crumbs = useMatches({
    select: (matches) =>
      matches.flatMap(({ pathname, staticData: { breadcrumb } }) =>
        breadcrumb === undefined ? [] : [{ pathname, label: breadcrumb }],
      ),
  });
  const current = crumbs.at(-1);

  if (current === undefined) {
    return undefined;
  }
  return (
    <>
      <Separator orientation="vertical" className="data-vertical:h-4 data-vertical:self-auto" />
      <Breadcrumb aria-label={t("nav.breadcrumb")}>
        <BreadcrumbList>
          {/* 狭い画面では、上位の項目と区切りを隠し、現在の画面だけを出す。 */}
          {crumbs.slice(0, -1).map(({ pathname, label }) => (
            <Fragment key={pathname}>
              <BreadcrumbItem className="hidden md:inline-flex">
                {/* oxlint-disable-next-line jsx-a11y/anchor-is-valid -- href は render に渡した Link が付ける。 */}
                <BreadcrumbLink render={<Link to={pathname} activeOptions={{ exact: true }} />}>
                  {t(label)}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="hidden md:block" />
            </Fragment>
          ))}
          <BreadcrumbItem>
            <BreadcrumbPage>{t(current.label)}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    </>
  );
};
