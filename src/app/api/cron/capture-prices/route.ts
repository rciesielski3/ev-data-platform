import { NextRequest, NextResponse } from "next/server";

import { isCronAuthorized, unauthorizedResponse } from "@/lib/cron/authorize";
import { capturePriceSummary } from "@/server/jobs/capture-price-summary";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handleCapture = async (request: NextRequest) => {
  if (!isCronAuthorized(request)) {
    return unauthorizedResponse();
  }

  try {
    const result = await capturePriceSummary();

    if (result.status === "skipped") {
      console.error(
        `[cron/capture-prices] Skipped: ${result.reason}`,
        JSON.stringify(result.counts),
      );

      return NextResponse.json(result, { status: 502 });
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("[cron/capture-prices] Error:", error);

    return NextResponse.json({ error: "Capture failed" }, { status: 500 });
  }
};

export const GET = handleCapture;
export const POST = handleCapture;
