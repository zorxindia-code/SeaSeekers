import type { Metadata } from "next";
import Breadcrumb from "@/components/Breadcrumb";
import JsonLd from "@/components/JsonLd";
import Markdown from "@/components/Markdown";
import PageTransition from "@/components/PageTransition";
import SiteHeader from "@/components/SiteHeader";
import SmoothScroll from "@/components/SmoothScroll";
import { Footer } from "@/components/sections/Charter";
import { POLICIES, POLICIES_UPDATED, type PolicyPath } from "@/lib/policies";
import { breadcrumbLd, pageMetadata } from "@/lib/server/seo";
import { getSite } from "@/lib/server/site";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function policyMetadata(path: PolicyPath): Promise<Metadata> {
  const { title, description } = POLICIES[path];
  const site = await getSite();
  return pageMetadata({ title: `${title} | Sea Seakers`, description, image: site.content["home.seo"].image }, `/${path}`);
}

/** One of the policies linked from the footer; the text is in lib/policies */
export default async function PolicyPage({ path }: { path: PolicyPath }) {
  const site = await getSite();
  const { title, body } = POLICIES[path];
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: title, path: `/${path}` }])} />
      <SiteHeader site={site} home={false} />
      <PageTransition>
        <main id="top" tabIndex={-1} className="outline-none">
          <article>
            <header className="bg-navy-deep pb-14 pt-40 text-white md:pb-20 md:pt-52">
              <div className="mx-auto max-w-[52rem] px-4 md:px-12">
                <div className="text-white/70">
                  <Breadcrumb steps={[{ name: "Home", href: "/" }, { name: title }]} />
                </div>
                <h1 className="display t-hero mt-6">{title}</h1>
                <p className="mt-5 text-[0.875rem] text-white/65">
                  Last updated <time dateTime={POLICIES_UPDATED}>{day.format(new Date(POLICIES_UPDATED))}</time>
                </p>
              </div>
            </header>
            <section data-tone="foam" className="pb-20 pt-14">
              <div className="mx-auto max-w-[52rem] px-4 md:px-12">
                <Markdown text={body(site.content.business)} />
              </div>
            </section>
          </article>
        </main>
      </PageTransition>
      <Footer site={site} home={false} />
      <SmoothScroll />
    </>
  );
}
