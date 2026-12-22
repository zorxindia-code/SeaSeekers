import Image from "next/image";
import Link from "next/link";
import { ViewTransition } from "react";
import Title, { headingStyle, Tagged } from "@/components/Title";
import { book, whatsapp } from "@/lib/links";
import { tourSlug } from "@/lib/tours";
import { BTN, LINK } from "@/lib/motion";
import type { Site } from "@/lib/server/site";

const out = { target: "_blank", rel: "noopener noreferrer" } as const;

/** The words on the first screen, over the scroll film (app/page.tsx): the name of the house rises from behind a line */
export function HeroWords({ site }: { site: Site }) {
  const hero = site.content["home.hero"];
  const H = (hero.tag || "h1") as "h1";
  return (
    <div className="hero-words container-x flex h-full flex-col items-start justify-end pb-[calc(clamp(2.5rem,7vh,5rem)+100lvh-100svh)] text-left">
      <H className="display text-[calc(min(11vw,12svh)*var(--h-scale,1))] leading-[0.95] lg:text-[calc(min(6.5vw,13svh)*var(--h-scale,1))]" style={headingStyle(hero.size)}>
        <span className="block overflow-clip pb-[0.06em]">
          <span className="hero-name block">
            {hero.line1} {hero.line2}
          </span>
        </span>
        {/* what the site is about, in the one H1 of the page: the name alone tells Google nothing */}
        <span className="mt-4 block font-sans text-[clamp(1rem,1.6vw,1.4rem)] leading-snug tracking-normal">Yacht rental in Dubai</span>
      </H>
      <Tagged tag={hero.bodyTag} as="p" className="mt-3 max-w-xl leading-relaxed text-white/85">
        {hero.body}
      </Tagged>
      <p className="mt-7">
        {/* to the fleet: every yacht, each with its own price, trip lengths and booking */}
        <Link href="/yachts" className={`${BTN} border border-white/70 px-7 py-3 text-white hover:bg-white hover:text-navy-deep`}>
          Explore our yachts
        </Link>
      </p>
    </div>
  );
}

/** What the house is, beside a picture that opens from a small window as it is scrolled to */
export function About({ site }: { site: Site }) {
  const about = site.content["home.about"];
  const { ask } = site.content["home.welcome"];
  const [lead, ...more] = about.body;
  return (
      <section id="about" data-tone="foam" className="py-[clamp(4rem,7vw,7rem)]">
        <div className="container-x grid items-center gap-x-16 gap-y-9 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <p data-aos="fade-up" className="display t-hero">
              About us
            </p>
            <Title heading={about} as="h2" data-lines className="mt-5 text-[calc(clamp(1.05rem,1.7vw,1.5rem)*var(--h-scale,1))] leading-snug text-(--accent)" />
            <Tagged tag={about.bodyTag} as="p" data-aos="fade-up" className="mt-5 t-lead [text-wrap:pretty]">
              {lead}
            </Tagged>
            {more.map((p, i) => (
              <Tagged tag={about.bodyTag} as="p" key={i} data-aos="fade-up" className="mt-4 leading-relaxed text-(--mute)">
                {p}
              </Tagged>
            ))}
            <p data-aos="fade-up" className="mt-7">
              <a href={whatsapp(site.content.business)} {...out} className={LINK}>
                {ask}
              </a>
            </p>
          </div>
          <div data-scene="window" className="relative aspect-[5/4] max-lg:order-first lg:col-span-6 lg:aspect-square lg:max-h-[36rem] lg:w-full">
            <div data-pic className="absolute inset-0 overflow-hidden rounded-port">
            <Image src={about.portrait} alt={site.alts[about.portrait] ?? ""} fill sizes="(min-width: 1024px) 48vw, 100vw" className="object-cover" />
            </div>
          </div>
        </div>
      </section>
  );
}

/** The tours: tall strips side by side; the one pointed at opens (globals.css: .strips). On phones they are stacked. */
export function Tours({ site }: { site: Site }) {
  const tours = site.content["home.tours"];
  const [opener] = tours.items;
  return (
    <section id="tours" data-tone="deep" className="py-[clamp(3rem,5vw,5rem)]">
      <div className="container-x text-center">
        <Title heading={tours} as="h2" data-lines className="display t-section" />
        <Tagged tag={tours.bodyTag} as="p" data-aos="fade-up" className="mx-auto mt-5 max-w-xl t-lead text-(--mute)">
          {tours.body}
        </Tagged>
      </div>
      <ul data-scene="strips" className="strips container-x mt-[clamp(2rem,4vw,3.5rem)]">
        {tours.items.map((t) => (
          <li key={t.name}>
            <Link href={`/tours/${tourSlug(t.name)}`} data-cursor="View" className="card-focus absolute inset-0 block text-white">
              <ViewTransition name={`tour-${tourSlug(t.name)}`} share="morph" default="none">
                <div className="absolute inset-0 overflow-hidden">
                  <Image
                    src={t.image}
                    alt={site.alts[t.image] || `${t.name}, Dubai`}
                    fill
                    sizes="(min-width: 1024px) 45vw, 100vw"
                    className="strip-img object-cover"
                    style={{ objectPosition: t.focus || undefined }}
                  />
                </div>
              </ViewTransition>
              <span className="card-shade absolute inset-0" />
              <span data-words className="absolute inset-x-5 bottom-5 block">
                <Tagged tag={tours.itemTag} as="h3" className="display t-card lg:whitespace-nowrap">
                  {t.name}
                </Tagged>
                <span className="strip-more block text-[0.9rem] text-white/85">View the tour</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p data-aos="fade-up" className="container-x mt-9 text-center">
        <a href={book(site.content.business, `${opener.name} tour`)} {...out} className={LINK}>
          Book the {opener.name} tour
        </a>
      </p>
    </section>
  );
}
