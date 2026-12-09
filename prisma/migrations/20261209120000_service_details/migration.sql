-- The details of a service: its boat, guests, captain and crew, full-day price, extras, routes and safety equipment.
-- Every column has a default, so the services already saved keep working and show nothing new until they are edited.
ALTER TABLE "Service"
  ADD COLUMN "spec" VARCHAR(120) NOT NULL DEFAULT '',
  ADD COLUMN "guests" VARCHAR(4) NOT NULL DEFAULT '',
  ADD COLUMN "captains" VARCHAR(3) NOT NULL DEFAULT '',
  ADD COLUMN "crew" VARCHAR(3) NOT NULL DEFAULT '',
  ADD COLUMN "fullDayPrice" VARCHAR(12) NOT NULL DEFAULT '',
  ADD COLUMN "extras" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "routes" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "safety" TEXT[] DEFAULT ARRAY[]::TEXT[];
