-- CreateTable
CREATE TABLE IF NOT EXISTS "GscMetrics" (
    "id" TEXT NOT NULL,
    "siteUrl" TEXT NOT NULL,
    "totalKeywords" INTEGER NOT NULL,
    "avgImpressions" DOUBLE PRECISION NOT NULL,
    "avgClicks" DOUBLE PRECISION NOT NULL,
    "avgCtr" DOUBLE PRECISION NOT NULL,
    "lastCalculated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GscMetrics_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "GscMetrics_siteUrl_key" ON "GscMetrics"("siteUrl");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "GscMetrics_siteUrl_idx" ON "GscMetrics"("siteUrl");
