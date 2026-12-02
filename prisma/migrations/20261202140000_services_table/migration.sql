-- CreateTable
CREATE TABLE "Service" (
    "id" CHAR(36) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "title" VARCHAR(60) NOT NULL,
    "summary" VARCHAR(300) NOT NULL DEFAULT '',
    "body" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "points" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "amenities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "price" VARCHAR(12) NOT NULL DEFAULT '',
    "priceUnit" VARCHAR(20) NOT NULL DEFAULT 'hour',
    "seoTitle" VARCHAR(120) NOT NULL DEFAULT '',
    "seoDescription" VARCHAR(320) NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Service_slug_key" ON "Service"("slug");

-- CreateIndex
CREATE INDEX "Service_sortOrder_idx" ON "Service"("sortOrder");

