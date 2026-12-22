-- The crew taking a booking off their list no longer removes it: the customer keeps seeing it on /orders.
ALTER TABLE "Booking" ADD COLUMN "hiddenAt" TIMESTAMP(3);
