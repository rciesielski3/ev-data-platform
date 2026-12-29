"use client";

import { useMemo, useRef, useState } from "react";

import {
  searchNearby,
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

export const useNearbyStations = ({ connector, minPowerKw, operator, payment }: NearbyFilters) => {
  const [state, setState] = useState<NearbyState>({ phase: "idle" });
  const stationsRef = useRef<NearbyStation[] | null>(null);
  // The permission prompt has no timeout, so the button stays usable and only the latest attempt counts.
  const attemptRef = useRef(0);

  const locate = async () => {
    const attempt = ++attemptRef.current;
    const update = (next: NearbyState) => {
      if (attempt === attemptRef.current) setState(next);
    };

    if (!("geolocation" in navigator)) {
      update({ phase: "error", error: "unsupported" });
      return;
    }

    update({ phase: "locating" });

    let position: GeolocationPosition;
    try {
      position = await getPosition();
    } catch (error) {
      const code = (error as GeolocationPositionError).code;
      update({ phase: "error", error: GEOLOCATION_ERRORS[code] ?? "unavailable" });
      return;
    }

    try {
      if (!stationsRef.current) {
        const response = await fetch("/api/stations/nearby-index?v=2", { signal: AbortSignal.timeout(20_000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        stationsRef.current = ((await response.json()) as { stations: NearbyStation[] }).stations;
      }
    } catch (error) {
      console.error("map: failed to load nearby stations", error);
      update({ phase: "error", error: "fetch" });
      return;
    }

    const { latitude, longitude } = position.coords;
    update({ phase: "ready", origin: { latitude, longitude }, stations: stationsRef.current });
  };

  const found = useMemo(
    () =>
      state.phase === "ready"
        ? searchNearby(state.stations, state.origin, { connector, minPowerKw, operator, payment })
        : null,
    [state, connector, minPowerKw, operator, payment],
  );

  const isFar = found?.isFar ?? false;
  const results = useMemo(() => found?.results ?? [], [found]);

  const reset = () => {
    attemptRef.current += 1;
    setState({ phase: "idle" });
  };

  return {
    phase: state.phase,
    error: state.phase === "error" ? state.error : null,
    origin: state.phase === "ready" && !isFar ? state.origin : null,
    results,
    isFar,
    locate,
    reset,
  };
};
