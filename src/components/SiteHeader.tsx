import ChatBot from "@/components/ChatBot";
import Cursor from "@/components/Cursor";
import FloatingSocial from "@/components/FloatingSocial";
import Header from "@/components/Header";
import PreviewBar from "@/components/PreviewBar";
import { chatData } from "@/lib/chat";
import { seatsByService } from "@/lib/server/boats";
import { publishedCategories } from "@/lib/server/categories";
import { company } from "@/lib/content";
import { whatsapp } from "@/lib/links";
import type { Site } from "@/lib/server/site";

/**
 * What the chat answers out of: the yachts of the website and the services the admin priced. Both are kept until
 * something is published, so this is written into each page ahead of time rather than fetched while someone waits.
 */
async function Chat({ site }: { site: Site }) {
  const data = chatData(site, await publishedCategories(), await seatsByService());
  return <ChatBot data={data} whatsapp={whatsapp(site.content.business)} />;
}

export default function SiteHeader({ site, home }: { site: Site; home?: boolean }) {
  const { business, "layout.header": header } = site.content;
  return (
    <>
      {site.preview && <PreviewBar />}
      <a
        href="#top"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-gold focus:px-6 focus:py-3 focus:text-ink"
      >
        Skip to the content
      </a>
      <Header
        links={header.links}
        cta={header.cta}
        email={business.email}
        mobile={business.mobile}
        logoAlt={site.alts[company.logo.src] || business.name}
        home={home}
      />
      {/* WhatsApp, Instagram and Facebook at the right edge, on every page, with the chat's own button after them */}
      <FloatingSocial site={site}>
        <Chat site={site} />
      </FloatingSocial>
      <Cursor />
    </>
  );
}
