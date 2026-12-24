import { NextRequest, NextResponse } from "next/server";

import { runEipaImport } from "@/lib/sources/eipa/importer";
import { isCronAuthorized, unauthorizedResponse } from "@/lib/cron/authorize";
import { notifyImportFailure } from "@/lib/slack/notify";

export const GET = async (request: NextRequest) => {
  if (!isCronAuthorized(request)) {
    return unauthorizedResponse();
  }

  try {
    const result = await runEipaImport();

    if (result.status === "FAILED" || result.status === "PARTIAL") {
      await notifyImportFailure(
        "EIPA",
        result.status,
        undefined,
        result.failed,
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("[cron/import-eipa] Error:", error);
    await notifyImportFailure(
      "EIPA",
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
