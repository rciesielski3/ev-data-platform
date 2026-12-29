import { Navigation } from "lucide-react";

import Button from "@/components/ui/Button";
import { buildNavigationHref } from "@/features/charging/station-details";

type NavigateButtonProps = {
  latitude: number;
  longitude: number;
  label: string;
  stationName?: string;
};

const NavigateButton = ({ latitude, longitude, label, stationName }: NavigateButtonProps) => {
  const href = buildNavigationHref(latitude, longitude);

  return href ? (
    <Button
      as="a"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title="Google Maps"
      aria-label={stationName ? `${label}: ${stationName}` : undefined}
      size="sm"
      className="gap-1.5"
    >
      <Navigation className="h-4 w-4" aria-hidden />
      {label}
    </Button>
  ) : null;
};

export default NavigateButton;
