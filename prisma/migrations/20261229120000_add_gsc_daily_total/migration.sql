-- CreateTable
CREATE TABLE "GscDailyTotal" (
    "id" TEXT NOT NULL,
    "siteUrl" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "clicks" INTEGER NOT NULL,
    "impressions" INTEGER NOT NULL,
    "ctr" DOUBLE PRECISION NOT NULL,
    "position" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "GscDailyTotal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GscDailyTotal_siteUrl_date_key" ON "GscDailyTotal"("siteUrl", "date");

