// Public chargers only, PLN/kWh. EIPA prices read 2026-12-29, 10th-90th percentile per point
// (newest kWh price, at most 365 days old, per-minute fees excluded). AC: 5,194 points.
// DC: envelope of 22-150 kW (3,194 points, 2.35-3.25) and 150 kW+ (2,165 points, 2.45-3.25).
const AC_TARIFF_PLN_PER_KWH: [number, number] = [1.75, 2.4];
const DC_TARIFF_PLN_PER_KWH: [number, number] = [2.35, 3.25];

// Real-world cold-weather range loss is widely reported in the 10-40% band depending on
// temperature and driving conditions; 15-30% is the commonly cited "typical winter" range.
const WINTER_RANGE_DERATING = [0.15, 0.3] as const;

const roundToWholePln = (value: number) => Math.round(value);

export type ChargingCostEstimate = {
  acCostRangePln: [number, number] | null;
  dcCostRangePln: [number, number] | null;
};

export const formatPlnRange = ([low, high]: [number, number]): string =>
  `${low}-${high} zł`;

export const buildChargingCostEstimate = (
  batteryCapacityKwhNet: number | null,
): ChargingCostEstimate | null => {
  if (batteryCapacityKwhNet === null || !Number.isFinite(batteryCapacityKwhNet)) {
    return null;
  }

  if (batteryCapacityKwhNet <= 0) {
    return null;
  }

  const toRange = ([low, high]: [number, number]): [number, number] => [
    roundToWholePln(batteryCapacityKwhNet * low),
    roundToWholePln(batteryCapacityKwhNet * high),
  ];

  return {
    acCostRangePln: toRange(AC_TARIFF_PLN_PER_KWH),
    dcCostRangePln: toRange(DC_TARIFF_PLN_PER_KWH),
  };
};

export type WinterRangeNote = {
  lowKm: number;
  highKm: number;
};

export const buildWinterRangeNote = (
  rangeWltpKm: number | null,
): WinterRangeNote | null => {
  if (rangeWltpKm === null || !Number.isFinite(rangeWltpKm) || rangeWltpKm <= 0) {
    return null;
  }

  const [minDerating, maxDerating] = WINTER_RANGE_DERATING;

  return {
    lowKm: Math.round(rangeWltpKm * (1 - maxDerating)),
    highKm: Math.round(rangeWltpKm * (1 - minDerating)),
  };
};
