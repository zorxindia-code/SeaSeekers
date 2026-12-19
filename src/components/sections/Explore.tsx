import Image from "next/image";
import ServiceIndex, { type IndexItem } from "@/components/ServiceIndex";
import Title, { Tagged } from "@/components/Title";
import { paragraphs } from "@/lib/categories";
import { FLEET } from "@/lib/fleet";
import { publishedCategories } from "@/lib/server/categories";
import type { Site } from "@/lib/server/site";

/** A few words of an about text, for the list */
const short = (about: string) => {
  const first = paragraphs(about)[0] ?? "";
  return first.length > 180 ? `${first.slice(0, 177).trimEnd()}…` : first;
};

/**
 * The services (Services page of the admin), as a list of large names with their pictures (ServiceIndex). Each opens
 * its page, which has no booking. Until a service is added: the yachts, as before.
 */
export async function Yachts({ site }: { site: Site }) {
  const yachts = site.content["home.yachts"];
  const categories = await publishedCategories();
  const shown: IndexItem[] = categories
    .filter((c) => c.photo)
    .map((c) => ({
      slug: c.slug,
      href: `/services/${c.slug}`,
      title: c.title,
      summary: short(c.about),
      meta: "",
      photo: c.photo,
      alt: site.alts[c.photo] || c.title,
    }));
  const services = site.content["services.items"].items;
  const items: IndexItem[] = FLEET.flatMap((f) => {
    const s = services.find((x) => x.slug === f.slug);
    if (!s) return [];
    const boat = yachts.items.find((y) => y.title.startsWith(f.yacht));
    const own = f.slug === "yacht-rental" || f.slug === "boat-rental";
    return [
      {
        slug: s.slug,
        href: `/yachts/${s.slug}`,
        title: own && boat ? boat.title : s.title,
        summary: s.summary,
        meta: boat ? (own ? `${boat.daily} a day · ${boat.hourly}` : `From ${boat.hourly}`) : "",
        photo: f.photo,
        alt: site.alts[f.photo] || (boat ? boat.title : s.title),
      },
    ];
  });
  // neither a service nor one of the first yachts: the list needs at least one
  const showcase = shown.length ? shown : items;
  return (
    <section id="services" data-tone="shallow" className="py-[clamp(3rem,5vw,5rem)]">
      <div className="container-x mb-[clamp(2rem,4vw,3.5rem)]">
        <Title heading={yachts} as="h2" data-lines className="display max-w-[16em] t-section" />
      </div>
      {showcase.length ? (
        <ServiceIndex items={showcase} />
      ) : (
        <p className="container-x t-lead text-(--mute)">Our services are on their way.</p>
      )}
    </section>
  );
}

export function OnBoard({ site }: { site: Site }) {
  const onboard = site.content["home.onboard"];
  return (
    <>
      {/* the salon as a large card, the words on it */}
      <section id="on-board" data-tone="foam" className="pt-[clamp(3rem,5vw,5rem)]">
        <div className="container-x">
        <div data-tone="deep" data-scene="drift" className="relative flex min-h-[min(68svh,34rem)] items-end overflow-hidden rounded-port pb-[clamp(2rem,4vw,3.5rem)] pt-32 text-center text-(--fg)">
        <Image data-pic src={onboard.salon} alt={site.alts[onboard.salon] ?? ""} fill sizes="100vw" className="object-cover" />
        <span className="hero-shade absolute inset-0" />
        <div className="container-x relative">
          <Title heading={onboard} as="h2" data-aos="fade-up" className="display mx-auto max-w-[18em] t-section" />
          <Tagged tag={onboard.bodyTag} as="p" data-aos="fade-up" className="mx-auto mt-5 max-w-xl t-lead text-white/85">
            {onboard.body}
          </Tagged>
        </div>
        </div>
        </div>
      </section>
      <section id="comforts" data-tone="foam" className="py-[clamp(3rem,5vw,5rem)]">
        <div className="container-x grid items-center gap-x-16 gap-y-12 lg:grid-cols-12">
          <ul className="grid gap-x-10 sm:grid-cols-2 lg:col-span-7">
            {onboard.items.map((c, i) => (
              <li key={i} data-aos="fade-up" data-aos-delay={(i % 2) * 110} className="comfort flex cursor-pointer items-start gap-5 border-t border-(--rule) py-7">
                <Image src={c.icon} alt="" width={48} height={48} loading="eager" className="size-10 shrink-0 opacity-70 brightness-0" />
                <div>
                  <Tagged tag={onboard.itemTag} as="h3" className="display text-[1.2rem] md:text-[1.5rem] leading-tight">
                    {c.label}
                  </Tagged>
                  <p className="mt-1.5 leading-relaxed text-(--mute)">{c.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <div data-aos="fade-up" data-aos-img className="relative hidden aspect-[5/4] overflow-hidden rounded-port lg:col-span-5 lg:block lg:aspect-square">
            {/* not on phones or tablets: the list of comforts says it there */}
            <Image src={onboard.cabin} alt={site.alts[onboard.cabin] ?? ""} fill sizes="(min-width: 1024px) 40vw, 1px" className="object-cover" />
          </div>
        </div>
      </section>
    </>
  );
}
