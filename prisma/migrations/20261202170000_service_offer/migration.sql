-- An offer on a service: a lower price until a date ("" = no offer / no end date)
ALTER TABLE "Service" ADD COLUMN "offerPrice" VARCHAR(12) NOT NULL DEFAULT '';
ALTER TABLE "Service" ADD COLUMN "offerUntil" VARCHAR(10) NOT NULL DEFAULT '';
