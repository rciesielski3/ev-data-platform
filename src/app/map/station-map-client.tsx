"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import type { LayerGroup, Map as LeafletMap } from "leaflet";

import NearbyResults from "@/app/map/nearby-results";
import { useNearbyStations } from "@/app/map/use-nearby-stations";
import Button from "@/components/ui/Button";
import { groupByPosition } from "@/features/charging/nearby-stations";
import { escapeHtml } from "@/lib/utils/escape-html";
import {
  OSM_TILE_LAYER_ATTRIBUTION,
  OSM_TILE_LAYER_URL,
  StationGroupCard,
  buildStationMarkerIcon,
} from "@/features/charging/leaflet-tile-layer";
import { buildNavigationHref } from "@/features/charging/station-details";
import { buildStationDetailsHref } from "@/features/charging/station-details-href";
import type { StationMapFilters, StationMapGroup } from "@/features/charging/station-map";
import { STATION_POWER_CLASSES } from "@/features/charging/station-map-power";

type StationMapClientProps = {
  groups: StationMapGroup[];
  /** Passing filters turns on the "near me" search. */
  filters?: StationMapFilters;
};

const DEFAULT_CENTER: [number, number] = [51.7, 18.6];
const DEFAULT_ZOOM = 6.3;
const MARKER_BATCH_SIZE = 100;

const StationMapClient = ({ groups, filters }: StationMapClientProps) => {
  const t = useTranslations("map");
  const tCommon = useTranslations("common");
  const mapElementRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerLayerRef = useRef<LayerGroup | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const nearby = useNearbyStations(filters ?? {});
  const { origin, results } = nearby;
  const locateButtonRef = useRef<HTMLDivElement | null>(null);
  const [mapSetupRevision, setMapSetupRevision] = useState(0);

  const featuredGroups = useMemo(() => groups.slice(0, 8), [groups]);

  const buildPopupHtml = useCallback((group: StationMapGroup) => {
    const formatPower = (powerKw: number | null) =>
      powerKw === null
        ? t("client.powerUnknown")
        : t("client.upToPower", { power: powerKw });

    const primaryStation = group.stations[0];

    if (group.stationCount === 1 && primaryStation) {
      const navigationHref = buildNavigationHref(group.latitude, group.longitude);

      return `
  <article class="station-map-popup">
    <p>${escapeHtml(group.operatorNames[0] ?? "")}</p>

    <h3>${escapeHtml(primaryStation.name)}</h3>

    <div class="station-map-popup-chips">
      <span class="station-map-popup-chip station-map-popup-chip-power">
        ${escapeHtml(formatPower(group.maxPowerKw))}
      </span>

      ${group.connectorLabels
        .slice(0, 3)
        .map(
          (connector) => `
            <span class="station-map-popup-chip">
              ${escapeHtml(connector)}
            </span>
          `,
        )
        .join("")}
    </div>

    <a
      class="station-map-popup-link"
      href="${escapeHtml(buildStationDetailsHref(primaryStation.id))}"
    >
      ${escapeHtml(t("client.viewStationDetailsLink"))}
    </a>
    ${
      navigationHref
        ? `<a class="station-map-popup-link" target="_blank" rel="noopener noreferrer" href="${escapeHtml(navigationHref)}">${escapeHtml(tCommon("navigateLabel"))}</a>`
        : ""
    }
  </article>
`;
    }

    const stationLinks = group.stations
      .slice(0, 3)
      .map(
        (station) =>
          `<li><a href="${escapeHtml(buildStationDetailsHref(station.id))}">${escapeHtml(
            station.name,
          )}</a></li>`,
      )
      .join("");
    const extraCount =
      group.distinctStationCount > 3 ? group.distinctStationCount - 3 : 0;

    return `
  <article class="station-map-popup">
    <p>${escapeHtml(group.operatorNames.slice(0, 3).join(", "))}</p>

    <h3>${escapeHtml(
      t("client.stationsNearbyPopup", {
        count: group.stationCount,
      }),
    )}</h3>

    <div class="station-map-popup-chips">
      <span class="station-map-popup-chip station-map-popup-chip-power">
        ${escapeHtml(formatPower(group.maxPowerKw))}
      </span>

      ${group.connectorLabels
        .slice(0, 3)
        .map(
          (connector) => `
            <span class="station-map-popup-chip">
              ${escapeHtml(connector)}
            </span>
          `,
        )
        .join("")}
    </div>

    <ul class="station-map-popup-list">
      ${stationLinks}
    </ul>

    ${
      extraCount > 0
        ? `<p class="station-map-popup-more">
             ${escapeHtml(
               t("client.moreStationsInArea", {
                 count: extraCount,
               }),
             )}
           </p>`
        : ""
    }
  </article>
`;
  }, [t, tCommon]);

  useEffect(() => {
    let cancelled = false;

    const setupMap = async () => {
      if (!mapElementRef.current || mapRef.current) {
        return;
      }

      const leaflet = await import("leaflet");

      if (cancelled || !mapElementRef.current) {
        return;
      }

      leafletRef.current = leaflet;

      const map = leaflet
        .map(mapElementRef.current, {
          scrollWheelZoom: true,
          zoomControl: true,
        })
        .setView(DEFAULT_CENTER, DEFAULT_ZOOM);

      leaflet
        .tileLayer(OSM_TILE_LAYER_URL, {
          attribution: OSM_TILE_LAYER_ATTRIBUTION,
          maxZoom: 19,
        })
        .addTo(map);

      const markerLayer = leaflet.layerGroup().addTo(map);
      mapRef.current = map;
      markerLayerRef.current = markerLayer;
      setMapSetupRevision((revision) => revision + 1);
      setTimeout(() => map.invalidateSize(), 0);
    };

    void setupMap();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
      leafletRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const markerLayer = markerLayerRef.current;
    const leaflet = leafletRef.current;

    if (mapSetupRevision === 0 || !map || !markerLayer || !leaflet) {
      return;
    }

    let cancelled = false;

    markerLayer.clearLayers();

    if (groups.length === 0) {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
      return;
    }

    if (groups.length === 1) {
      map.setView([groups[0].latitude, groups[0].longitude], 12);
    } else {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
    }

    const renderMarkers = async () => {
      for (let start = 0; start < groups.length; start += MARKER_BATCH_SIZE) {
        for (const group of groups.slice(start, start + MARKER_BATCH_SIZE)) {
          leaflet
            .marker([group.latitude, group.longitude], {
              icon: buildStationMarkerIcon(leaflet, {
                count: group.stationCount,
                powerClass: group.powerClass,
              }),
              title:
                group.stationCount === 1
                  ? group.stations[0]?.name
                  : t("client.markerTitleMultiple", {
                      count: group.stationCount,
                    }),
            })
            .bindPopup(() => buildPopupHtml(group), { maxWidth: 320 })
            .addTo(markerLayer);
        }

        await new Promise((resolve) => setTimeout(resolve, 0));

        if (cancelled) {
          return;
        }
      }
    };

    renderMarkers().catch((error: unknown) => {
      console.error("map: failed to render markers", error);
    });

    return () => {
      cancelled = true;
    };
  }, [groups, mapSetupRevision, t, buildPopupHtml]);

  useEffect(() => {
    const map = mapRef.current;
    const markerLayer = markerLayerRef.current;
    const leaflet = leafletRef.current;

    if (mapSetupRevision === 0 || !map || !markerLayer || !leaflet || !origin) {
      return;
    }

    const layer = leaflet.layerGroup().addTo(map);
    markerLayer.remove();

    const position: [number, number] = [origin.latitude, origin.longitude];
    leaflet
      .circleMarker(position, { radius: 9, weight: 3, color: "#ffffff", fillColor: "#2563eb", fillOpacity: 1 })
      .bindTooltip(t("nearby.yourPosition"))
      .addTo(layer);

    const stationName = (name: string) =>
      name === "Charging station" ? tCommon("chargingStationFallback") : name;

    for (const group of groupByPosition(results)) {
      const [first] = group;
      const navigationHref = buildNavigationHref(first.latitude, first.longitude);
      const items = group
        .map(
          (station) =>
            `<h3>${escapeHtml(stationName(station.name))}</h3><a class="station-map-popup-link" href="${escapeHtml(buildStationDetailsHref(station.id))}">${escapeHtml(t("client.viewStationDetailsLink"))}</a>`,
        )
        .join("");

      leaflet
        .marker([first.latitude, first.longitude], {
          icon: buildStationMarkerIcon(leaflet, { count: group.length }),
          title: group.map((station) => stationName(station.name)).join(", "),
        })
        .bindPopup(
          `<article class="station-map-popup">${items}${
            navigationHref
              ? `<a class="station-map-popup-link" target="_blank" rel="noopener noreferrer" href="${escapeHtml(navigationHref)}">${escapeHtml(tCommon("navigateLabel"))}</a>`
              : ""
          }</article>`,
          { maxHeight: 260 },
        )
        .addTo(layer);
    }

    map.fitBounds(
      [position, ...results.map((station): [number, number] => [station.latitude, station.longitude])],
      { padding: [40, 40], maxZoom: 14 },
    );

    return () => {
      // On unmount the map is already destroyed by the setup cleanup.
      if (mapRef.current !== map) return;
      layer.remove();
      markerLayer.addTo(map);
    };
  }, [origin, results, groups, mapSetupRevision, t, tCommon]);

  const showAll = () => {
    nearby.reset();
    locateButtonRef.current?.querySelector("button")?.focus();
    mapRef.current?.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
  };

  const status =
    nearby.phase === "locating"
      ? t("nearby.locating")
      : nearby.error
        ? t(`nearby.errors.${nearby.error}`)
        : nearby.isFar
          ? t("nearby.farFromPoland")
          : nearby.phase === "ready" && results.length === 0
            ? t("nearby.noResults")
            : origin
              ? t("nearby.found", { count: results.length })
              : "";

  const provinceNote = nearby.phase === "ready" && filters?.province ? t("nearby.provinceIgnored") : "";

  return (
    <section className="grid gap-6 lg:grid-cols-[3fr_1fr]">
      {filters && (
        <div ref={locateButtonRef} className="flex flex-wrap items-center gap-3 lg:col-span-2">
          <Button type="button" onClick={() => void nearby.locate()}>
            <LocateFixed className="h-4 w-4" aria-hidden />
            {t("nearby.button")}
          </Button>
          {nearby.phase === "ready" && (
            <Button type="button" variant="secondary" onClick={showAll}>
              {t("nearby.showAll")}
            </Button>
          )}
          <p role="status" className="muted text-sm">
            {[status, provinceNote].filter(Boolean).join(" ")}
          </p>
        </div>
      )}

      <div className="overflow-hidden rounded-[2rem] border border-forest/10 bg-paper shadow-[var(--shadow-soft)]">
        <div
          ref={mapElementRef}
          className="relative z-0 h-[32rem] min-h-[24rem] w-full lg:h-[42rem]"
          aria-label="Charging station map"
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200 px-4 py-3 text-xs">
          <span className="muted">{t("legend.title")}</span>
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {STATION_POWER_CLASSES.map((powerClass) => (
              <li key={powerClass} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`station-map-legend-swatch station-map-marker-${powerClass}`}
                />
                <span className="font-medium text-slate-700">
                  {t(`legend.${powerClass}`)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <aside className="max-h-[32rem] space-y-3 overflow-y-auto pr-1 lg:h-[42rem] lg:max-h-none">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight text-forest">
            {origin ? t("nearby.title") : t("client.mapResultsTitle")}
          </h2>
        </div>

        {origin ? (
          <NearbyResults results={results} />
        ) : featuredGroups.length === 0 ? (
          <div className="card text-sm text-forest/70">
            {t("client.noStationsMatch")}
          </div>
        ) : (
          featuredGroups.map((group) => (
            <StationGroupCard key={group.id} group={group} />
          ))
        )}
      </aside>
    </section>
  );
};

export default StationMapClient;
