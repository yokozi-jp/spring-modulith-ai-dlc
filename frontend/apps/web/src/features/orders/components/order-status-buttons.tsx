import { Button } from "@frontend/ui/button";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

/** 下書きの注文の確定と取消。 */
export const OrderStatusButtons = ({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => void;
  onCancel: () => void;
}): ReactElement => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" onClick={onConfirm}>
        {t("orders.detail.confirm")}
      </Button>
      <Button type="button" variant="destructive" onClick={onCancel}>
        {t("orders.detail.cancel")}
      </Button>
    </div>
  );
};
