"use client";

import { useMemo, useRef, useState } from "react";

import {
  findNearestStations,
  isFarFromPoland,
  type Coordinates,
  type NearbyFilters,
  type NearbyStation,
} from "@/features/charging/nearby-stations";

type NearbyError = "unsupported" | "denied" | "unavailable" | "timeout" | "fetch";

type NearbyState =
  | { phase: "idle" }
  | { phase: "locating" }
  | { phase: "error"; error: NearbyError }
  | { phase: "ready"; origin: Coordinates; stations: NearbyStation[] };

const GEOLOCATION_ERRORS: Record<number, NearbyError> = { 1: "denied", 2: "unavailable", 3: "timeout" };

const getPosition = () =>
  new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10_000, maximumAge: 60_000 });
  });

export const useNearbyStations = ({ connector, minPowerKw }: NearbyFilters) => {
  const [state, setState] = useState<NearbyState>({ phase: "idle" });
  const stationsRef = useRef<NearbyStation[] | null>(null);

  const locate = async () => {
    if (!("geolocation" in navigator)) {
      setState({ phase: "error", error: "unsupported" });
      return;
    }

    setState({ phase: "locating" });

    let position: GeolocationPosition;
    try {
      position = await getPosition();
    } catch (error) {
      const code = (error as GeolocationPositionError).code;
      setState({ phase: "error", error: GEOLOCATION_ERRORS[code] ?? "unavailable" });
      return;
    }

    try {
      if (!stationsRef.current) {
        const response = await fetch("/api/stations/nearby-index");
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        stationsRef.current = ((await response.json()) as { stations: NearbyStation[] }).stations;
      }
    } catch (error) {
      console.error("map: failed to load nearby stations", error);
      setState({ phase: "error", error: "fetch" });
      return;
    }

    const { latitude, longitude } = position.coords;
    setState({ phase: "ready", origin: { latitude, longitude }, stations: stationsRef.current });
  };

  const found = useMemo(
    () =>
      state.phase === "ready"
        ? findNearestStations(state.stations, state.origin, { connector, minPowerKw })
        : null,
    [state, connector, minPowerKw],
  );

  const isFar = Boolean(found?.[0] && isFarFromPoland(found[0].distanceKm));
  const results = useMemo(() => (found && !isFar ? found : []), [found, isFar]);

  return {
    phase: state.phase,
    error: state.phase === "error" ? state.error : null,
    origin: state.phase === "ready" && !isFar ? state.origin : null,
    results,
    isFar,
    locate,
    reset: () => setState({ phase: "idle" }),
  };
};
