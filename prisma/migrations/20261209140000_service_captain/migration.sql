-- Captains: made on the Captains page of the admin panel, picked in the form of a service.
-- The boat (spec) and the number of captains are no longer asked: both columns were empty in every service.
CREATE TABLE "Captain" (
    "id" CHAR(36) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "phone" VARCHAR(30) NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Captain_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Captain_sortOrder_idx" ON "Captain"("sortOrder");

ALTER TABLE "Service" DROP COLUMN "spec",
DROP COLUMN "captains",
ADD COLUMN "captainId" CHAR(36);

CREATE INDEX "Service_captainId_idx" ON "Service"("captainId");

ALTER TABLE "Service" ADD CONSTRAINT "Service_captainId_fkey" FOREIGN KEY ("captainId") REFERENCES "Captain"("id") ON DELETE SET NULL ON UPDATE CASCADE;
