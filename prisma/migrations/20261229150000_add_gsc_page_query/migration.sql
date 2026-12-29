-- CreateTable
CREATE TABLE "GscPageQuery" (
    "id" TEXT NOT NULL,
    "siteUrl" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL,
    "impressions" INTEGER NOT NULL,
    "position" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "GscPageQuery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GscPageQuery_siteUrl_page_query_key" ON "GscPageQuery"("siteUrl", "page", "query");

