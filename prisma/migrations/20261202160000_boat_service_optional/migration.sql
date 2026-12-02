-- Deleting a service no longer deletes (or is blocked by) its boats: they stay, with no service (serviceId NULL).
ALTER TABLE "Boat" ALTER COLUMN "serviceId" DROP NOT NULL;
ALTER TABLE "Boat" DROP CONSTRAINT "Boat_serviceId_fkey";
ALTER TABLE "Boat" ADD CONSTRAINT "Boat_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;
