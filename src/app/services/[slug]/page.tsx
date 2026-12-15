import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import JsonLd from "@/components/JsonLd";
import PageTransition from "@/components/PageTransition";
import SiteHeader from "@/components/SiteHeader";
import SmoothScroll from "@/components/SmoothScroll";
import { Footer } from "@/components/sections/Charter";
import { paragraphs } from "@/lib/categories";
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

/** One service: its picture and what it is. Nothing to book here. */
export default async function ServicePage({ params }: Props) {
  const [site, c] = await Promise.all([getSite(), getCategory((await params).slug)]);
  if (!c) notFound();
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
          <section data-tone="deep" className="relative flex min-h-[52svh] items-end overflow-hidden pb-14 pt-40 md:pb-20">
            {c.photo && <Image src={c.photo} alt={site.alts[c.photo] || c.title} fill preload fetchPriority="high" sizes="100vw" className="object-cover" />}
            <span className="stage-shade" />
            <div className="container-x relative text-white">
              <h1 className="display t-hero">{inDubai(c.title)}</h1>
            </div>
          </section>
          <section data-after-hero data-tone="foam" className="py-16 md:py-24">
            <div className="container-x max-w-3xl">
              <h2 data-aos="fade-up" className="font-serif text-[1.6rem]">
                About {c.title}
              </h2>
              <div data-aos="fade-up" className="mt-5 space-y-5 t-lead text-(--mute)">
                {paragraphs(c.about).map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </div>
          </section>
        </main>
      </PageTransition>
      <Footer site={site} home={false} />
      <SmoothScroll key={c.slug} />
    </>
  );
}
