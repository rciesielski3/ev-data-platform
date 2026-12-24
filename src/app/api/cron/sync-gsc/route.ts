import { NextRequest, NextResponse } from 'next/server';
import { isCronAuthorized, unauthorizedResponse } from '@/lib/cron/authorize';
import { syncGscData } from '@/server/jobs/sync-gsc';

export const dynamic = 'force-dynamic';

const handleSync = async (req: NextRequest) => {
  if (!isCronAuthorized(req)) {
    return unauthorizedResponse();
  }

  try {
    const result = await syncGscData();
    return NextResponse.json(
      {
        success: true,
        keywordsUpserted: result.keywordsUpserted,
        snapshotsCreated: result.snapshotsCreated,
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('[cron/sync-gsc] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Sync failed',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
};

export const GET = handleSync;
export const POST = handleSync;
