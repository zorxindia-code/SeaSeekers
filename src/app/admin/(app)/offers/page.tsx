import type { Metadata } from "next";
import OfferManager from "@/components/admin/OfferManager";
import Heading from "@/components/studio/Heading";
import { withUser } from "@/lib/server/session";
import { getSections } from "@/lib/server/studio";

export const instant = false;
export const metadata: Metadata = { title: "Offers" };

/** A lower price on a service until a day. Kept with the service; the Services page shows the same fields. */
export default async function Offers() {
  const [, sections] = await withUser("ADMIN", getSections);
  return (
    <>
      <Heading
        title="Offers"
        text="Give a service a lower price for a while. Its page and card show the offer with the usual price crossed out from its first day, and hide it after the last day. Changes are live as soon as you save."
      />
      <OfferManager initial={sections["services.items"].value} />
    </>
  );
}
