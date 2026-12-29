"use client";

import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useTransition, type FormEvent } from "react";

import Button from "@/components/ui/Button";
import FilterField from "@/components/ui/FilterField";
import type { MapOptions } from "@/features/charging/map-filter-options";
import type { StationMapFilters } from "@/features/charging/station-map";
import Card from "@/components/ui/Card";

type StationMapFiltersClientProps = {
  filters: StationMapFilters;
  options: MapOptions;
};

const POWER_OPTIONS = [22, 50, 100, 150, 250];

const StationMapFiltersClient = ({
  filters,
  options,
}: StationMapFiltersClientProps) => {
  const t = useTranslations("map");
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  const updateFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);
    const params = new URLSearchParams();

    for (const key of ["province", "connector", "minPowerKw", "operator", "payment"]) {
      const value = formData.get(key)?.toString().trim();

      if (value) {
        params.set(key, value);
      }
    }

    const query = params.toString();

    startTransition(() => {
      router.replace(query ? `${pathname}?${query}` : pathname);
    });
  };

  const clearFilters = () => {
    // With nothing applied the URL does not change, so the form has to be reset here.
    formRef.current?.reset();
    startTransition(() => {
      router.replace(pathname);
    });
  };

  return (
    <Card className="mb-6 !rounded-[2rem] !p-5 sm:!p-6">
      <form ref={formRef} onSubmit={updateFilters} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <FilterField label={t("provinceLabel")}>
          <select
            name="province"
            defaultValue={filters.province ?? ""}
            className="field-control"
          >
            <option value="">{t("allProvinces")}</option>
            {options.provinces.map((province) => (
              <option key={province} value={province}>
                {province}
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label={t("connectorLabel")}>
          <select
            name="connector"
            defaultValue={filters.connector ?? ""}
            className="field-control"
          >
            <option value="">{t("anyConnector")}</option>
            {options.connectors.map((connectorType) => (
              <option key={connectorType} value={connectorType}>
                {connectorType}
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label={t("minPowerLabel")}>
          <select
            name="minPowerKw"
            defaultValue={filters.minPowerKw?.toString() ?? ""}
            className="field-control"
          >
            <option value="">{t("anyPower")}</option>
            {POWER_OPTIONS.map((power) => (
              <option key={power} value={power}>
                {power} kW+
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label={t("operatorLabel")}>
          <select name="operator" defaultValue={filters.operator ?? ""} className="field-control">
            <option value="">{t("allOperators")}</option>
            {options.operators.map((operator) => (
              <option key={operator} value={operator}>
                {operator}
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label={t("paymentLabel")}>
          <select name="payment" defaultValue={filters.payment ?? ""} className="field-control">
            <option value="">{t("anyPayment")}</option>
            <option value="card">{t("paymentCard")}</option>
            <option value="online">{t("paymentOnline")}</option>
          </select>
        </FilterField>

        <div className="flex flex-wrap items-end gap-3 sm:col-span-2 lg:col-span-1">
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? t("updatingButton") : t("updateButton")}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={clearFilters}
            disabled={isPending}
          >
            {t("clearButton")}
          </Button>
        </div>
      </form>
      <p className="muted mt-3 text-xs">{t("paymentNote")}</p>
    </Card>
  );
};

export default StationMapFiltersClient;
