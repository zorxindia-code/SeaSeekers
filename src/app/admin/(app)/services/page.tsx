import type { Metadata } from "next";
import CategoryManager from "@/components/studio/Categories";
import Heading from "@/components/studio/Heading";
import { listCategories } from "@/lib/server/categories";
import { withUser } from "@/lib/server/session";

export const instant = false;
export const metadata: Metadata = { title: "Services" };

/** The services the website shows: a name, an image and an about text each, with no booking. Each yacht picks one. */
export default async function Services() {
  const [, rows] = await withUser("ADMIN", () => listCategories().catch(() => []));
  return (
    <>
      <Heading title="Services" text="Add a service with its name, image and about text. It is shown on the home page; its page has no booking. Then pick it in the form of each yacht." />
      <CategoryManager initial={rows} />
    </>
  );
}
