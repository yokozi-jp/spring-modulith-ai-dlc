import { useListMembershipsSuspense } from "@frontend/api/endpoints/tenancy/tenancy";
import { Button } from "@frontend/ui/button";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useTenantSelection } from "@/features/tenancy/hooks/use-tenant-selection";

export const TenantsPage = (): ReactElement => {
  const { t } = useTranslation();
  const { data } = useListMembershipsSuspense();
  const { items } = data.data;
  const { isPending, failure, handleSelect } = useTenantSelection();

  if (items.length === 0) {
    return (
      <section
        className="flex flex-col gap-4 px-6 py-16 sm:px-10"
        aria-labelledby="tenants-heading"
      >
        <title>{t("tenancy.waitingHeading")}</title>
        <h1 id="tenants-heading" className="text-2xl font-semibold">
          {t("tenancy.waitingHeading")}
        </h1>
        <p className="text-muted-foreground">{t("tenancy.waitingDescription")}</p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-6 px-6 py-16 sm:px-10" aria-labelledby="tenants-heading">
      <title>{t("tenancy.chooseHeading")}</title>
      <div className="flex flex-col gap-2">
        <h1 id="tenants-heading" className="text-2xl font-semibold">
          {t("tenancy.chooseHeading")}
        </h1>
        <p className="text-muted-foreground">{t("tenancy.chooseDescription")}</p>
      </div>
      <ul className="flex flex-col items-start gap-3">
        {items.map(({ tenantId, tenantName }) => (
          <li key={tenantId} className="max-w-full">
            <Button
              type="button"
              className="h-auto min-h-8 max-w-full text-left wrap-anywhere whitespace-normal"
              disabled={isPending}
              onClick={() => {
                handleSelect(tenantId);
              }}
            >
              <span className="py-1">{tenantName}</span>
            </Button>
          </li>
        ))}
      </ul>
      <output className="block">{failure}</output>
    </section>
  );
};
