import type { Metadata } from "next";
import Link from "next/link";
import OrderCard from "@/components/OrderCard";
import PageTransition from "@/components/PageTransition";
import SiteHeader from "@/components/SiteHeader";
import SmoothScroll from "@/components/SmoothScroll";
import { Footer } from "@/components/sections/Charter";
import { BTN_GOLD, LINK } from "@/lib/motion";
import { ORDERS } from "@/lib/links";
import { googleLogin } from "@/lib/server/customer";
import { myOrders } from "@/lib/server/orders";
import { getSite } from "@/lib/server/site";

// The bookings someone has made, and where each one stands. It belongs to the person signed in, so it is never kept
// with the pages and never shown to Google: the page waits for the cookie instead of streaming around it.
export const instant = false;
export const metadata: Metadata = { title: "My Orders", robots: { index: false, follow: false } };

export default async function OrdersPage() {
  const [site, mine] = await Promise.all([getSite(), myOrders()]);
  const canSignIn = googleLogin();
  return (
    <>
      <SiteHeader site={site} home={false} />
      <PageTransition>
        <main id="top" tabIndex={-1} className="outline-none">
          <div data-after-hero>
            <section data-tone="foam" className="pb-20 pt-28 md:pb-28 md:pt-36">
              <div className="container-x">
                <h1 className="display t-section">My Orders</h1>

                {/* nobody signed in: there is nothing to look up until they do */}
                {!mine && (
                  <div className="mt-6 max-w-xl rounded-2xl border border-(--rule) bg-(--card) p-6">
                    <p className="t-lead text-(--mute)">
                      {canSignIn
                        ? "Sign in with the Google account you booked with, and every trip you have booked is here with how it is going."
                        : "Bookings are kept under the phone number you gave us. Write to us on WhatsApp and our captain will tell you where yours stands."}
                    </p>
                    {canSignIn && (
                      <p className="mt-5">
                        <a href={`/api/auth/google?next=${ORDERS}`} className={BTN_GOLD}>
                          Sign in with Google
                        </a>
                      </p>
                    )}
                  </div>
                )}

                {/* signed in, nothing booked yet */}
                {mine && mine.orders.length === 0 && (
                  <div className="mt-6 max-w-xl rounded-2xl border border-(--rule) bg-(--card) p-6">
                    <p className="t-lead text-(--mute)">
                      Nothing booked yet under {mine.customer.email}. Pick a yacht and the booking will show up here.
                    </p>
                    <p className="mt-5">
                      <Link href="/yachts" className={BTN_GOLD}>
                        See the yachts
                      </Link>
                    </p>
                  </div>
                )}

                {mine && mine.orders.length > 0 && (
                  <>
                    <p className="mt-3 t-lead text-(--mute)">Everything booked with {mine.customer.email}, newest first.</p>
                    <ul className="mt-8 grid gap-5">
                      {mine.orders.map((o) => (
                        <OrderCard key={o.ref} order={o} />
                      ))}
                    </ul>
                    <p className="mt-10">
                      <Link href="/yachts" className={LINK}>
                        Book another trip
                      </Link>
                    </p>
                  </>
                )}
              </div>
            </section>
          </div>
        </main>
      </PageTransition>
      <Footer site={site} home={false} />
      <SmoothScroll />
    </>
  );
}
