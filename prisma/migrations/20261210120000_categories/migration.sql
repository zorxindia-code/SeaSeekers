-- Services as the website now shows them (name, picture, about; no booking). What was called a service is now a yacht:
-- the table Service keeps its name and its rows, and each one may pick the service it is under.
ALTER TABLE "Service" ADD COLUMN "categoryId" CHAR(36);

CREATE TABLE "Category" (
    "id" CHAR(36) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "title" VARCHAR(60) NOT NULL,
    "photo" VARCHAR(191) NOT NULL DEFAULT '',
    "about" VARCHAR(3000) NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Category_slug_key" ON "Category"("slug");
CREATE INDEX "Category_sortOrder_idx" ON "Category"("sortOrder");
CREATE INDEX "Service_categoryId_idx" ON "Service"("categoryId");

ALTER TABLE "Service" ADD CONSTRAINT "Service_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
