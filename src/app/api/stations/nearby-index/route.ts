import { NextResponse } from "next/server";

import { getStationIndex } from "@/lib/db/station-index";

export const dynamic = "force-dynamic";

export const GET = async () => {
  const { stations, isFallback } = await getStationIndex();

  return NextResponse.json(
    { stations },
    { headers: { "Cache-Control": `public, s-maxage=${isFallback ? 300 : 3600}, stale-while-revalidate=86400` } },
  );
};
