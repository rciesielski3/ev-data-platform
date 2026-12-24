import { NextRequest, NextResponse } from "next/server";

import { runOpenEvImport } from "@/lib/sources/openev/importer";
import { isCronAuthorized, unauthorizedResponse } from "@/lib/cron/authorize";
import { notifyImportFailure } from "@/lib/slack/notify";

export const GET = async (request: NextRequest) => {
  if (!isCronAuthorized(request)) {
    return unauthorizedResponse();
  }

  try {
    const result = await runOpenEvImport();

    if (result.status === "FAILED" || result.status === "PARTIAL") {
      await notifyImportFailure(
        "OpenEV",
        result.status,
        undefined,
        result.failed,
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("[cron/import-openev] Error:", error);
    await notifyImportFailure(
      "OpenEV",
      "FAILED",
      error instanceof Error ? error.message : "Import failed",
    );

    return NextResponse.json(
      {
        error: "Import failed",
      },
      { status: 500 },
    );
  }
};
