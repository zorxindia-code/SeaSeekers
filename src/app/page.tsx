import type { Metadata } from "next";
import JsonLd from "@/components/JsonLd";
import PageTransition from "@/components/PageTransition";
import SiteHeader from "@/components/SiteHeader";
import MotionRoot from "@/components/MotionRoot";
import ScrollFilm from "@/components/ScrollFilm";
import { heroFilm } from "@/lib/content";
import { About, HeroWords, Tours } from "@/components/sections/Story";
import { OnBoard, Yachts } from "@/components/sections/Explore";
import { Faq, Footer, Reviews } from "@/components/sections/Charter";
import { businessLd, faqLd, pageMetadata, websiteLd } from "@/lib/server/seo";
import { getSite } from "@/lib/server/site";

// getSite() checks for an editor's preview (draft cookie), which a client-side navigation here cannot know in advance:
// the same reason as the other pages that read the site. The content itself is cached ("use cache" in getSite), so
// the page still renders quickly; this only turns off the dev overlay's instant-navigation check.
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata((await getSite()).content["home.seo"], "/");
}

export default async function Home() {
  const site = await getSite();
  return (
    // Behind the curtain of the hero (globals.css): while the ship's wheel turns, only the emblem is there — the bar
    // and the buttons at the edge wait. The mark is part of the page, so it is already there when the page is drawn;
    // ScrollFilm takes it off as the curtain parts. It holds no layout of its own (contents).
    <div data-curtain="up" className="contents">
      {/* without scripts the curtain never opens, so nothing of the website may be kept behind it */}
      <noscript>
        <style>{`[data-curtain] .curtain-in{opacity:1;translate:none;pointer-events:auto}`}</style>
      </noscript>
      <JsonLd data={[businessLd(site), websiteLd(site), faqLd(site)]} />
      <SiteHeader site={site} />
      <PageTransition>
<main id="top" tabIndex={-1} className="outline-none">
        {/* the drone film runs with the scroll; for its last screen the page slides up over it */}
        <ScrollFilm
          frames={heroFilm.frames}
          pace={heroFilm.pace}
          src={heroFilm.src}
          length={heroFilm.length}
          captions={[]}
          intro={<HeroWords site={site} />}
          overlap
        />
        <div data-after-hero className="relative z-10 -mt-[100lvh] bg-foam motion-reduce:mt-0 noscript:mt-0">
          <About site={site} />
          <Yachts site={site} />
          <Tours site={site} />
          <OnBoard site={site} />
          <Reviews site={site} />
          <Faq site={site} />
        </div>
      </main>
</PageTransition>
      <Footer site={site} />
      {/* Last: its effect runs after the page has hydrated and the sections exist */}
      <MotionRoot />
    </div>
  );
}
