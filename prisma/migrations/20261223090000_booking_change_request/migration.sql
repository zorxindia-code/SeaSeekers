-- A change the customer asks for waits here until the crew approve it in the admin panel. The booking's own day and
-- time are left alone meanwhile, so a boat the crew are holding never moves under them. All nullable: every booking
-- already made has nothing asked for.
ALTER TABLE "Booking" ADD COLUMN "askedDate" DATE;
ALTER TABLE "Booking" ADD COLUMN "askedTime" VARCHAR(5);
ALTER TABLE "Booking" ADD COLUMN "askedHours" INTEGER;
ALTER TABLE "Booking" ADD COLUMN "askedGuests" INTEGER;
ALTER TABLE "Booking" ADD COLUMN "askedNote" VARCHAR(1000);
ALTER TABLE "Booking" ADD COLUMN "askedAt" TIMESTAMP(3);
