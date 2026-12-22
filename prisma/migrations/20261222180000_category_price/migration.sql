-- What a service costs when a visitor adds it to a trip: AED, or "" when it is free with the trip.
ALTER TABLE "Category" ADD COLUMN "price" VARCHAR(12) NOT NULL DEFAULT '';
