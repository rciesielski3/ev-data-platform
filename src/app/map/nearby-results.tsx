"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import Card from "@/components/ui/Card";
import NavigateButton from "@/components/ui/navigate-button";
import type { NearbyResult } from "@/features/charging/nearby-stations";
import { buildStationDetailsHref } from "@/features/charging/station-details-href";
import { localizeFallback } from "@/lib/display/localize-fallback";

const NearbyResults = ({ results }: { results: NearbyResult[] }) => {
  const t = useTranslations("map");
  const tCommon = useTranslations("common");

  const stationName = (name: string) =>
    name === "Charging station" ? tCommon("chargingStationFallback") : name;

  return (
    <ol className="space-y-3">
      {results.map((station) => (
        <li key={station.id}>
          <Card className="bg-slate-50">
            <p className="text-xs font-medium uppercase tracking-wide text-emerald-700">
              {t("nearby.distance", { km: Math.round(station.distanceKm * 10) / 10 })}
            </p>
            <h3 className="mt-1 text-lg font-semibold text-slate-950">
              <Link href={buildStationDetailsHref(station.id)} className="hover:underline">
                {stationName(station.name)}
              </Link>
            </h3>
            <p className="muted mt-1 text-sm">
              {localizeFallback(station.operator, tCommon)}
              {" · "}
              {station.maxPowerKw === null
                ? t("client.powerUnknown")
                : t("client.upToPower", { power: station.maxPowerKw })}
            </p>
            <div className="mt-3">
              <NavigateButton
                latitude={station.latitude}
                longitude={station.longitude}
                label={tCommon("navigateLabel")}
                stationName={stationName(station.name)}
              />
            </div>
          </Card>
        </li>
      ))}
    </ol>
  );
};

export default NearbyResults;
