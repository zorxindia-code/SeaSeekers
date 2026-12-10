import type { Metadata } from "next";
import ServiceManager from "@/components/admin/ServiceManager";
import Heading from "@/components/studio/Heading";
import { withUser } from "@/lib/server/session";
import { getSections } from "@/lib/server/studio";
import { sectionByKey } from "@/lib/studio/fields";

export const instant = false;
export const metadata: Metadata = { title: "Yachts" };

/**
 * The yachts on the website (the table and the content key are still called services). The admin's changes are published at once.
 * No MediaProvider here: alt text is SEO work, done in the SEO studio, so the pictures show no alt text field.
 */
export default async function Yachts() {
  const [, sections] = await withUser("ADMIN", getSections);
  const section = sectionByKey("services.items")!;
  return (
    <>
      <Heading title="Yachts" text="Add a yacht with its service, captain, price per hour, amenities, boats, about text and photos. Every change goes live as soon as you save it. Every change goes live as soon as you save it." />
      <ServiceManager fields={section.fields} initial={sections["services.items"].value} />
    </>
  );
}
