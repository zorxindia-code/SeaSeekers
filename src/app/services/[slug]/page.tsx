import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CloudinaryImage from "@/components/CloudinaryImage";
import { CardArrow } from "@/components/Icons";
import JsonLd from "@/components/JsonLd";
import PageTransition from "@/components/PageTransition";
import Rail from "@/components/Rail";
import SiteHeader from "@/components/SiteHeader";
import SmoothScroll from "@/components/SmoothScroll";
import { Footer } from "@/components/sections/Charter";
import { paragraphs } from "@/lib/categories";
import { whatsapp } from "@/lib/links";
import { BTN_GOLD, LINK } from "@/lib/motion";
import { getCategory, publishedCategories } from "@/lib/server/categories";
import { breadcrumbLd, categoryLd, pageMetadata } from "@/lib/server/seo";
import { getSite } from "@/lib/server/site";
import { fitDescription, inDubai } from "@/lib/studio/seo";

// Waits for the service instead of streaming it in, so an unknown address answers with a real 404
export const instant = false;

type Props = { params: Promise<{ slug: string }> };

// the build needs at least one address to check this route: without any service, one that is not found
export const generateStaticParams = async () => {
  const slugs = (await publishedCategories()).map(({ slug }) => ({ slug }));
  return slugs.length ? slugs : [{ slug: "none" }];
};

const describe = ({ title, about }: { title: string; about: string }) => {
  const [first = "", ...more] = paragraphs(about);
  return fitDescription(first, ...more, `${inDubai(title)} with Sea Seakers Yachts & Boats.`);
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await getCategory((await params).slug);
  if (!c) return { title: "Not found", robots: { index: false } };
  return pageMetadata(
    { title: `${inDubai(c.title)} | Sea Seakers Yachts`, description: describe(c), image: c.photo },
    `/services/${c.slug}`,
  );
}

/** One service: what it is beside its picture, then the other services. Nothing to book here. */
export default async function ServicePage({ params }: Props) {
  const { slug } = await params;
  const [site, all] = await Promise.all([getSite(), publishedCategories()]);
  const at = all.findIndex((x) => x.slug === slug);
  if (at < 0) notFound();
  const c = all[at];
  // the ones after this one, round to the start, so every page shows others
  const others = [...all.slice(at + 1), ...all.slice(0, at)].filter((x) => x.photo);
  return (
    <>
      <JsonLd
        data={[
          categoryLd(c, describe(c)),
          breadcrumbLd([
            { name: "Services", path: "/#services" },
            { name: c.title, path: `/services/${c.slug}` },
          ]),
        ]}
      />
      <SiteHeader site={site} home={false} />
      <PageTransition>
        <main id="top" tabIndex={-1} className="outline-none">
          <div data-after-hero>
            <section data-tone="shallow" className="pb-14 pt-24 md:pb-20 md:pt-28">
              <div className="container-x mb-7">
                <Link
                  href="/#services"
                  className="group inline-flex items-center gap-2.5 rounded-xl border border-(--rule) bg-(--card) py-2 pl-3 pr-4 text-(--accent) transition-colors duration-300 hover:border-(--accent)"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-4 transition-[translate] duration-300 group-hover:-translate-x-1">
                    <path d="M19 12H5m6-6-6 6 6 6" />
                  </svg>
                  Back to services
                </Link>
              </div>
              <div className="container-x grid items-center gap-x-14 gap-y-9 lg:grid-cols-12">
                <div className={c.photo ? "lg:col-span-6" : "lg:col-span-8"}>
                  <h1 className="display t-section">{inDubai(c.title)}</h1>
                  <h2 data-aos="fade-up" className="mt-6 border-t border-(--rule) pt-6 text-[1rem] md:text-[1.125rem] font-medium text-(--accent)">
                    About
                  </h2>
                  <div data-aos="fade-up" className="mt-3 space-y-4 t-lead text-(--mute)">
                    {paragraphs(c.about).map((p, i) => (
                      <p key={i}>{p}</p>
                    ))}
                  </div>
                  <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
                    <Link href="/yachts" className={BTN_GOLD}>
                      See the yachts
                    </Link>
                    <a href={whatsapp(site.content.business)} target="_blank" rel="noopener noreferrer" className={LINK}>
                      Ask on WhatsApp
                    </a>
                  </div>
                </div>
                {c.photo && (
                  <div data-aos="fade-up" data-aos-img className="relative aspect-[4/3] overflow-hidden rounded-port max-lg:order-first lg:col-span-6">
                    <CloudinaryImage
                      src={c.photo}
                      alt={site.alts[c.photo] || c.title}
                      fill
                      preload
                      fetchPriority="high"
                      sizes="(min-width: 1024px) 48vw, 100vw"
                      quality={100}
                      className="object-cover"
                    />
                  </div>
                )}
              </div>
            </section>

            {others.length > 0 && (
              <section data-tone="foam" className="py-14 md:py-20">
                <Rail
                  label="More services"
                  head={
                    <h2 data-aos="fade-up" className="display t-title">
                      More services
                    </h2>
                  }
                >
                  {others.map((o, i) => (
                    <li
                      key={o.slug}
                      data-aos="zoom-in"
                      data-aos-delay={Math.min(i, 3) * 90}
                      className="w-[72%] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] md:w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-4.5rem)/4)]"
                    >
                      <Link
                        href={`/services/${o.slug}`}
                        data-cursor="View"
                        className="group card-focus relative block aspect-[4/3] overflow-hidden rounded-port text-white"
                      >
                        <CloudinaryImage
                          src={o.photo}
                          alt={site.alts[o.photo] || o.title}
                          fill
                          sizes="(min-width: 1024px) 24vw, (min-width: 640px) 50vw, 72vw"
                          quality={100}
                          className="card-img object-cover"
                        />
                        <span className="card-shade absolute inset-0" />
                        <span className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3">
                          <span className="display t-card">{o.title}</span>
                          <span className="max-sm:hidden">
                            <CardArrow />
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </Rail>
              </section>
            )}
          </div>
        </main>
      </PageTransition>
      <Footer site={site} home={false} />
      <SmoothScroll key={c.slug} />
    </>
  );
}
