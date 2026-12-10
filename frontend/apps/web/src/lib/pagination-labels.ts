import type { DataTableLabels } from "@frontend/ui/data-table";
import type { TFunction } from "i18next";

/** DataTable の labels に、catalog の pagination.* の文言を渡す。テーブル画面はこの関数を使い、文言を並べ直さない。 */
export const paginationLabels = (t: TFunction): DataTableLabels => ({
  pagination: t("pagination.label"),
  firstPage: t("pagination.first"),
  previousPage: t("pagination.previous"),
  nextPage: t("pagination.next"),
  lastPage: t("pagination.last"),
  pageStatus: (page, pageCount) => t("pagination.status", { page, pageCount }),
});
