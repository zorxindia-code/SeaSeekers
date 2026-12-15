-- Customers who signed in with Google to book. Bookings made before stay as they are, without a customer.
CREATE TABLE "Customer" (
    "id" CHAR(36) NOT NULL,
    "googleId" VARCHAR(255) NOT NULL,
    "email" VARCHAR(160) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "lastLoginAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Customer_googleId_key" ON "Customer"("googleId");

ALTER TABLE "Booking" ADD COLUMN "customerId" CHAR(36);
CREATE INDEX "Booking_customerId_idx" ON "Booking"("customerId");
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
