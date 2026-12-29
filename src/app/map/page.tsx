import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import Notice from "@/components/ui/Notice";
import PageHeader from "@/components/ui/PageHeader";
import StationMapFiltersClient from "@/app/map/station-map-filters-client";
import StationMapClient from "@/app/map/station-map-client";
import { buildMapOptions, resolveMapFilters, toMapStation } from "@/features/charging/map-filter-options";
import { filterMapStations } from "@/features/charging/nearby-stations";
import {
  formatStationMapDto,
  groupStationMapDtos,
  sampleLocations,
  type StationMapParams,
} from "@/features/charging/station-map";
import { getStationIndex } from "@/lib/db/station-index";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import AnimatedCount from "@/components/ui/CountUp";

export const revalidate = 600;

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("map");
  return {
    alternates: { canonical: "/map" },
    title: t("metaTitle"),
    description: t("metaDescription"),
  };
};


const MAP_STATION_LIMIT = 1000;

const getMapData = async (params: StationMapParams) => {
  const { stations } = await getStationIndex();
  const options = buildMapOptions(stations);
  const filters = resolveMapFilters(params, options);
  const matching = filterMapStations(stations, filters);
  const stationDtos = sampleLocations(matching, MAP_STATION_LIMIT).map((station) =>
    formatStationMapDto(toMapStation(station)),
  );

  return {
    filters,
    options,
    stationDtos,
    groups: groupStationMapDtos(stationDtos),
    total: matching.length,
    isLimited: matching.length > MAP_STATION_LIMIT,
  };
};

const MapPanelLoading = () => (
  <>
    <div className="card mb-6 grid gap-4 !rounded-[2rem] !p-5 sm:!p-6 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="h-12 animate-pulse rounded-xl bg-forest/10"
        />
      ))}
    </div>
    <div className="mb-4 h-5 w-96 max-w-full animate-pulse rounded-2xl bg-forest/10" />
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="h-[32rem] animate-pulse rounded-[2rem] bg-forest/10 lg:h-[42rem]" />
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-28 animate-pulse rounded-[1.5rem] bg-forest/10"
          />
        ))}
      </div>
    </div>
  </>
);

const MapDataPanel = async ({ params }: { params: StationMapParams }) => {
  const t = await getTranslations("map");

  const data = await getMapData(params);
  const { filters } = data;

  return (
    <>
      <StationMapFiltersClient
        key={JSON.stringify(filters)}
        filters={filters}
        options={data.options}
      />

      <div>
        <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-5">
          <Card className="text-center !p-4 sm:!p-6">
            <p className="font-display text-2xl font-bold tracking-tight text-forest sm:text-4xl">
              <AnimatedCount end={data.total} />
            </p>
            <p className="muted mt-1 text-xs sm:text-sm">{t("totalStations")}</p>
          </Card>

          <Card className="text-center !p-4 sm:!p-6">
            <p className="font-display text-2xl font-bold tracking-tight text-forest sm:text-4xl">
              <AnimatedCount end={data.stationDtos.length} />
            </p>
            <p className="muted mt-1 text-xs sm:text-sm">{t("displayedStations")}</p>
          </Card>

          <Card className="text-center !p-4 sm:!p-6">
            <p className="font-display text-2xl font-bold tracking-tight text-forest sm:text-4xl">
              <AnimatedCount end={data.groups.length} />
            </p>
            <p className="muted mt-1 text-xs sm:text-sm">{t("mapMarkers")}</p>
          </Card>
        </div>

        {data.isLimited && (
          <div className="mb-4 text-xs">
            <Notice
              description={t("limitedDescription", {
                limit: MAP_STATION_LIMIT,
              })}
              tone="warning"
            ></Notice>
          </div>
        )}

        <StationMapClient groups={data.groups} filters={filters} />
      </div>
    </>
  );
};

const StationMapPage = async ({
  searchParams,
}: {
  searchParams: Promise<StationMapParams>;
}) => {
  const t = await getTranslations("map");
  const params = await searchParams;

  return (
    <main className="page-shell pb-20 pt-12 sm:pt-16">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <Button as={Link} href="/stations" variant="secondary">
              {t("searchListLink")}
            </Button>
            <Button as={Link} href="/insights" variant="secondary">
              {t("viewInsightsLink")}
            </Button>
          </>
        }
      />

      <Suspense fallback={<MapPanelLoading />}>
        <MapDataPanel params={params} />
      </Suspense>
    </main>
  );
};

export default StationMapPage;
