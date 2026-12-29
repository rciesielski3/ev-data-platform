import type { StationSummaryParts } from "@/features/charging/station-summary";

type Translate = (key: string, params?: Record<string, string | number>) => string;

export const pickReadableStationName = (
  candidates: Array<string | null | undefined>,
): string | null =>
  candidates
    .map((value) => value?.trim() ?? "")
    .find((value) => /\p{L}/u.test(value)) ?? null;

const TITLE_MAX_LENGTH = 60;
const DESCRIPTION_MAX_LENGTH = 155;

const resolveSubject = (
  parts: StationSummaryParts,
  readableName: string | null,
  t: Translate,
): string =>
  readableName ??
  (parts.hasOperator
    ? t("metaTitleOperator", { operator: parts.operatorLabel })
    : t("metaTitleGeneric"));

export const buildStationMetaTitle = (
  parts: StationSummaryParts,
  readableName: string | null,
  t: Translate,
): string => {
  const name = resolveSubject(parts, readableName, t);
  const { city, powerLabel } = parts;

  const plain = city
    ? t("metaTitle", { name, city })
    : t("metaTitleFallback", { name });

  if (!powerLabel) return plain;

  const withPower = city
    ? t("metaTitleWithPower", { name, city, power: powerLabel })
    : t("metaTitleFallbackWithPower", { name, power: powerLabel });

  return withPower.length <= TITLE_MAX_LENGTH ? withPower : plain;
};

export const buildStationMetaDescription = (
  parts: StationSummaryParts,
  readableName: string | null,
  t: Translate,
): string => {
  const name = resolveSubject(parts, readableName, t);
  const operatorKnownInName =
    !parts.hasOperator ||
    name.toLowerCase().includes(parts.operatorLabel.toLowerCase());
  const subject = [
    name,
    parts.city,
  ]
    .filter(Boolean)
    .join(", ");
  const lead = t("metaDescriptionLead", {
    subject: operatorKnownInName
      ? subject
      : `${subject} (${parts.operatorLabel})`,
  });

  const connectors = parts.connectorLabels.join(", ");
  const facts =
    connectors && parts.powerLabel
      ? t("metaDescriptionFacts", { connectors, power: parts.powerLabel })
      : connectors
        ? t("metaDescriptionConnectors", { connectors })
        : parts.powerLabel
          ? t("metaDescriptionPower", { power: parts.powerLabel })
          : null;

  const tail = t("metaDescriptionTail");

  const candidates = [
    [lead, facts, tail],
    [lead, facts],
    [lead, tail],
    [lead],
  ].map((sentences) => sentences.filter(Boolean).join(" "));

  return (
    candidates.find((text) => text.length <= DESCRIPTION_MAX_LENGTH) ??
    candidates[candidates.length - 1]
  );
};
