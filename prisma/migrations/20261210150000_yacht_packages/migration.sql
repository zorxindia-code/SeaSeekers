-- Hour packages of a yacht: [{ hours, price, services }], each with the services (table Category) it includes.
ALTER TABLE "Service" ADD COLUMN "packages" JSONB NOT NULL DEFAULT '[]';
