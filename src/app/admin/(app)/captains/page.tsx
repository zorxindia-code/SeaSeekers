import type { Metadata } from "next";
import CaptainManager from "@/components/studio/Captains";
import Heading from "@/components/studio/Heading";
import { listCaptains } from "@/lib/server/captains";
import { withUser } from "@/lib/server/session";

export const instant = false;
export const metadata: Metadata = { title: "Captains" };

/** The captains of the boats. Each service picks its own from these, in its form. */
export default async function Captains() {
  const [, rows] = await withUser("ADMIN", () => listCaptains().catch(() => []));
  return (
    <>
      <Heading title="Captains" text="Add each captain once. Then pick one in the form of each service. The website shows only the name; the phone is for the team." />
      <CaptainManager initial={rows} />
    </>
  );
}
