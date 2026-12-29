import { NextRequest, NextResponse } from 'next/server';
import { isCronAuthorized, unauthorizedResponse } from '@/lib/cron/authorize';
import { syncGscData } from '@/server/jobs/sync-gsc';
import { syncGscDailyTotals } from '@/server/jobs/sync-gsc-totals';
import { syncGscPageQueries } from '@/server/jobs/sync-gsc-pages';

export const dynamic = 'force-dynamic';

const handleSync = async (req: NextRequest) => {
  if (!isCronAuthorized(req)) {
    return unauthorizedResponse();
  }

  try {
    const result = await syncGscData();
    const { daysUpserted } = await syncGscDailyTotals();
    const { pageQueriesStored } = await syncGscPageQueries();
    return NextResponse.json(
      {
        success: true,
        keywordsUpserted: result.keywordsUpserted,
        snapshotsCreated: result.snapshotsCreated,
        daysUpserted,
        pageQueriesStored,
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
