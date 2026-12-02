-- Boats point at their service by its id (a foreign key), not by its address text.
-- 1. the boat gets the id of the service its address names
ALTER TABLE "Boat" ADD COLUMN "serviceId" CHAR(36);
UPDATE "Boat" b SET "serviceId" = s."id" FROM "Service" s WHERE s."slug" = b."serviceSlug";
-- a boat without a service stops the migration: nothing is changed
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Boat" WHERE "serviceId" IS NULL) THEN
    RAISE EXCEPTION 'A boat has no service with its address: fix it first';
  END IF;
END $$;
ALTER TABLE "Boat" ALTER COLUMN "serviceId" SET NOT NULL;
DROP INDEX "Boat_serviceSlug_status_sortOrder_idx";
ALTER TABLE "Boat" DROP COLUMN "serviceSlug";
CREATE INDEX "Boat_serviceId_status_sortOrder_idx" ON "Boat"("serviceId", "status", "sortOrder");
ALTER TABLE "Boat" ADD CONSTRAINT "Boat_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2. the amenities of a service become rows that point at the amenity (a foreign key)
CREATE TABLE "ServiceAmenity" (
    "serviceId" CHAR(36) NOT NULL,
    "amenityId" CHAR(36) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ServiceAmenity_pkey" PRIMARY KEY ("serviceId", "amenityId")
);
CREATE INDEX "ServiceAmenity_amenityId_idx" ON "ServiceAmenity"("amenityId");
ALTER TABLE "ServiceAmenity" ADD CONSTRAINT "ServiceAmenity_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceAmenity" ADD CONSTRAINT "ServiceAmenity_amenityId_fkey" FOREIGN KEY ("amenityId") REFERENCES "Amenity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "ServiceAmenity" ("serviceId", "amenityId", "sortOrder")
  SELECT s."id", x.id, (x.n - 1)::INTEGER
  FROM "Service" s, unnest(s."amenities") WITH ORDINALITY AS x(id, n)
  JOIN "Amenity" a ON a."id" = x.id;
ALTER TABLE "Service" DROP COLUMN "amenities";
