import { Button } from "@frontend/ui/button";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

/** 409 の後の 2 つの選択肢。live region の外（直後）に置き、読み上げに button の名前を混ぜない。 */
export const ConflictChoices = ({
  onDiscard,
  onReapply,
}: {
  onDiscard: () => void;
  onReapply: () => void;
}): ReactElement => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" onClick={onDiscard}>
        {t("orders.detail.discardChanges")}
      </Button>
      <Button type="button" onClick={onReapply}>
        {t("orders.detail.reapplyChanges")}
      </Button>
    </div>
  );
};
