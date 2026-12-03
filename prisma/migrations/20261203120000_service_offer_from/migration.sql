-- The first day of an offer, YYYY-MM-DD (Dubai); "": from when it is saved
ALTER TABLE "Service" ADD COLUMN "offerFrom" VARCHAR(10) NOT NULL DEFAULT '';
