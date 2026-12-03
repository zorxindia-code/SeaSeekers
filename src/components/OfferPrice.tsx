"use client";

import { useSyncExternalStore } from "react";
import { offerOf, priceOf, type Service } from "@/lib/services";

// The price of a service, with its offer while there is one: the lower price, the usual one crossed out, how much is
// saved and the last day. The pages are kept until something is published, so whether the last day has passed is
// checked in the browser: after it, the usual price shows again without anyone publishing.

const noChanges = () => () => {};
/** Today in Dubai, YYYY-MM-DD */
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
const dayName = (ymd: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));

type Props = { service: Pick<Service, "price" | "priceUnit" | "offerPrice" | "offerUntil" | "offerFrom">; size?: "page" | "card" };

export default function OfferPrice({ service, size = "page" }: Props) {
  const offer = offerOf(service);
  // on the server and while the page starts: as published, except that an offer with a first day waits for the
  // browser's date (better the usual price a moment longer than an offer shown before it starts)
  const now = useSyncExternalStore(noChanges, today, () => "");
  const live = offer && (now ? (!offer.from || now >= offer.from) && (!offer.until || now <= offer.until) : !offer.from);
  const page = size === "page";

  if (!live) {
    const price = priceOf(service);
    if (!price) return null;
    return page ? (
      <p className="mt-4 flex items-baseline gap-2">
        <span className="font-serif text-[1.6rem] font-semibold leading-none">{price.amount}</span>
        <span className="text-(--mute)">{price.per}</span>
      </p>
    ) : (
      <p className="mt-3 flex items-baseline gap-1.5">
        <span className="font-semibold">{price.amount}</span>
        <span className="text-[0.9375rem] text-(--mute)">{price.per}</span>
      </p>
    );
  }

  return page ? (
    <div className="mt-4 rounded-[1rem] border border-(--accent)/40 bg-(--accent)/6 p-4">
      <p className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-(--accent) px-2.5 py-0.5 text-[0.75rem] font-semibold uppercase tracking-[0.08em] text-white">Offer</span>
        <span className="text-[0.875rem] font-medium text-(--accent)">Save {offer.off}%</span>
      </p>
      <p className="mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-serif text-[1.6rem] font-semibold leading-none">{offer.amount}</span>
        <span className="text-(--mute)">{offer.per}</span>
        <s className="text-(--mute)" aria-label={`instead of ${offer.was}`}>
          {offer.was}
        </s>
      </p>
      {offer.until && <p className="mt-1.5 text-[0.875rem] text-(--mute)">Until {dayName(offer.until)}</p>}
    </div>
  ) : (
    <p className="mt-3 flex flex-wrap items-baseline gap-x-1.5">
      <span className="rounded-full bg-(--accent) px-2 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-white">Offer</span>
      <span className="font-semibold">{offer.amount}</span>
      <span className="text-[0.9375rem] text-(--mute)">{offer.per}</span>
      <s className="text-[0.9375rem] text-(--mute)" aria-label={`instead of ${offer.was}`}>
        {offer.was}
      </s>
    </p>
  );
}
