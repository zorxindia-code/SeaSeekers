import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoatChoiceProvider, BoatChooser, ChosenGallery } from "@/components/BoatChoice";
import { fleetPhotos } from "@/lib/fleet";
import { Check } from "@/components/Icons";
import JsonLd from "@/components/JsonLd";
import PageTransition from "@/components/PageTransition";
import SiteHeader from "@/components/SiteHeader";
import SmoothScroll from "@/components/SmoothScroll";
import { Footer } from "@/components/sections/Charter";
import { book } from "@/lib/links";
/** the trip lengths offered when a yacht has no hour packages of its own; all of them are in HOURS */
const LENGTHS = [1, 2, 3, 4, 6, 24];
import { breadcrumbLd, pageMetadata, serviceLd } from "@/lib/server/seo";
import { getSite, publishedSite } from "@/lib/server/site";
import YachtTabs from "@/components/sections/YachtTabs";
import BoatStatus from "@/components/BoatStatus";
import TripPlanner from "@/components/TripPlanner";
import { packagesOf, serviceOptions } from "@/lib/categories";
import { publishedCategories } from "@/lib/server/categories";
import { ServiceFacts } from "@/components/sections/ServiceDetails";
import { amenitiesOf } from "@/lib/server/amenities";
import { captainName } from "@/lib/server/captains";
import { availableBoats } from "@/lib/server/boats";
import OfferPrice from "@/components/OfferPrice";
import { fitDescription, inDubai } from "@/lib/studio/seo";
import { getService, priceOf, servicesOf, yachtsFor } from "@/lib/services";

// Waits for the service instead of streaming it in, so an unknown address answers with a real 404
export const instant = false;

type Props = { params: Promise<{ slug: string }> };

// the build needs at least one address to check this route: without any yacht, one that is not found
export const generateStaticParams = async () => {
  const slugs = servicesOf(await publishedSite()).map(({ slug }) => ({ slug }));
  return slugs.length ? slugs : [{ slug: "none" }];
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite();
  const service = getService(site, (await params).slug);
  if (!service) return { title: "Not found", robots: { index: false } };
  return pageMetadata(
    {
      title: service.seoTitle || `${inDubai(service.title)} | Sea Seakers Yachts`,
      description: service.seoDescription || fitDescription(service.summary, "Book it in Dubai with Sea Seakers on WhatsApp."),
      image: service.photos[0],
    },
    `/yachts/${service.slug}`,
  );
}

export default async function ServicePage({ params }: Props) {
  const site = await getSite();
  const service = getService(site, (await params).slug);
  if (!service) notFound();
  const { business } = site.content;
  // the yachts and the trips on board them open on the picture they had on the home page, and show only that boat
  const photos = fleetPhotos(service.slug, service.photos);
  // the boats of this service that can be booked now; without any, the yachts as before
  const [boats, amenities, captain, categories] = await Promise.all([
    availableBoats(service.slug),
    amenitiesOf(service.amenities),
    captainName(service.captain),
    publishedCategories(),
  ]);
  const packages = packagesOf(service.packages, categories);
  // alt text of the photos of the service and of its boats (the gallery shows the chosen boat's)
  const alts = Object.fromEntries([...photos, ...boats.flatMap((b) => b.photos)].map((p) => [p, site.alts[p] ?? ""]));
  const yachts = boats.length ? boats.map((b) => b.name) : yachtsFor(service, site).map((y) => y.title);
  return (
    <>
      <JsonLd
        data={[
          serviceLd(service, site),
          breadcrumbLd([
            { name: site.content["yachts.intro"].title.replace(/\s+/g, " "), path: "/yachts" },
            { name: service.title, path: `/yachts/${service.slug}` },
          ]),
        ]}
      />
      <SiteHeader site={site} home={false} />
      <PageTransition>
<main id="top" tabIndex={-1} className="outline-none">
        <div data-after-hero>
          {/* the page opens on the service itself: room for the menu above */}
          <section data-tone="foam" className="pb-14 pt-28 md:pb-20 md:pt-36">
            <BoatChoiceProvider boats={boats}>
            <div className="container-x grid gap-x-12 gap-y-10 lg:grid-cols-12">
              {/* the photos, and under them what the yacht is like, one part at a time */}
              <div className="lg:col-span-7">
                {/* the photos of the boat chosen on the right; without boats, of the service */}
                <ChosenGallery aos="fade-up" morph={`service-${service.slug}`} first name={service.title} photos={photos} alts={alts} />
                {/* the boats to choose from, right under their photos */}
                <BoatChooser />
                <YachtTabs title={service.title} about={service.body} amenities={amenities} safety={service.safety ?? []} />
              </div>
              {/* both columns scroll together: nothing is pinned, so the page moves as one. Room on the right for
                  the chat buttons fixed at the edge of the window */}
              <div className="lg:col-span-5 lg:pr-6">
                <h1 className="display t-section">{service.title}</h1>
                {/* whether she can go out today, right where the trip is planned */}
                <BoatStatus slug={service.slug} className="mt-3" />
                <OfferPrice service={service} />
                <ServiceFacts service={service} captain={captain} />
                {/* the trip: how long, what is added to it, what it comes to, and booking */}
                <TripPlanner
                  service={{ slug: service.slug, title: service.title }}
                  yachts={yachts}
                  chat={book(business, service.title)}
                  packages={packages}
                  price={priceOf(service)?.value ?? 0}
                  priceUnit={service.priceUnit}
                  lengths={LENGTHS}
                  services={serviceOptions(categories)}
                  maxGuests={Number(service.guests) > 0 ? Number(service.guests) : 0}
                />
                {/* what comes with the trip, in the room the booking card leaves */}
                {service.points.length > 0 && (
                  <div className="mt-6 rounded-2xl border border-(--rule) bg-(--card) p-5">
                    <p className="kicker text-(--accent)">What comes with the trip</p>
                    <ul className="mt-3.5 grid gap-2.5">
                      {service.points.map((p, i) => (
                        <li key={`${p}-${i}`} className="flex gap-3 text-[0.9375rem] leading-snug">
                          <Check className="mt-0.5 size-4 shrink-0 text-(--accent)" />
                          {p}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
            </BoatChoiceProvider>
          </section>
        </div>
      </main>
</PageTransition>
      <Footer site={site} home={false} />
      <SmoothScroll key={service.slug} />
    </>
  );
}
