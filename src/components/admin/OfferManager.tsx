"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { confirmAndRun, toast } from "@/lib/notify";
import { offerOf, priceOf } from "@/lib/services";
import { send } from "@/lib/studio/client";
import type { Value } from "@/components/studio/Fields";
import { CardSkeleton } from "@/components/studio/ItemCard";
import Pager from "@/components/studio/Pager";
import { Badge, CARD, Icon, INPUT, LABEL, LINE, NAVY, Note, useLeaveGuard } from "@/components/studio/ui";

// The Offers page: every service in a row, with its price and the offer on it (a lower price, its first and last day).
// The list is searched and cut into pages on the server (/api/studio/services, the same as the Services page): typing
// waits until the keys stop (debounce), a newer search aborts the one on its way, and a slow one is given up.
// Saving one row puts the whole list of services on the website at once, like the Services page does.

const KEY = "services.items";
const PER_PAGE = 8; // the same as the search API
const WAIT = 350; // ms after the last key press before searching
const TIMEOUT = 8000; // ms before a search is given up

type Row = { index: number; item: Value };
type Found = { key: string; rows: Row[]; total: number; all: number; page: number; pages: number };
/** `percent`: what is typed in the % box, only while it is being typed (otherwise it is worked out from the price) */
type Draft = { offerPrice: string; offerFrom: string; offerUntil: string; percent?: string };

const draftOf = (item: Value): Draft => ({
  offerPrice: String(item.offerPrice ?? ""),
  offerFrom: String(item.offerFrom ?? ""),
  offerUntil: String(item.offerUntil ?? ""),
});
const dayName = (ymd: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
/** 20 from a usual price of 500 and an offer of 400; "" when it cannot be worked out */
const percentOf = (usual: number, offer: string) => {
  const n = Number(offer);
  return offer && Number.isFinite(n) && n > 0 && n < usual ? String(Math.round((1 - n / usual) * 1000) / 10) : "";
};
/** The offer price for a discount: 20% off 500 is 400, rounded to whole dirhams; "" for no discount */
const priceFor = (usual: number, percent: string) => {
  const p = Number(percent);
  return percent && Number.isFinite(p) && p > 0 && p < 100 ? String(Math.round(usual * (1 - p / 100))) : "";
};
const aed = new Intl.NumberFormat("en-US");

/** Today in Dubai, YYYY-MM-DD */
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());

/** The value, once it has stopped changing for `ms` */
function useDebounced<T>(value: T, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export default function OfferManager({ initial }: { initial: Value }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const items = value.items as Value[];
  /** what is typed in a row and not saved yet, by the place of the service in the whole list */
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);

  // ── search, on the server ─────────────────────────────────────────────────
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0); // asks again after a save
  const [found, setFound] = useState<Found | null>(null);
  const [searchError, setSearchError] = useState<{ key: string; text: string } | null>(null);
  const q = useDebounced(query.trim(), WAIT);
  const asking = `${q}|${page}|${version}`;

  useEffect(() => {
    const controller = new AbortController();
    // aborted by a newer search (the cleanup below) or after TIMEOUT, whichever comes first
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT)]);
    (async () => {
      try {
        const params = new URLSearchParams({ page: String(page) });
        if (q) params.set("q", q);
        const response = await fetch(`/api/studio/services?${params}`, { signal });
        const json = await response.json();
        if (!response.ok) throw new Error(json?.error ?? "Search failed");
        setFound({ key: asking, ...json });
        setSearchError(null);
      } catch (error) {
        if (controller.signal.aborted) return; // a newer search took over: nothing to show
        const timedOut = error instanceof DOMException && error.name === "TimeoutError";
        setSearchError({ key: asking, text: timedOut ? "The search took too long. Try again." : error instanceof Error ? error.message : "Search failed" });
      }
    })();
    return () => controller.abort();
  }, [q, page, version, asking]);

  const typing = query.trim() !== q;
  const loading = typing || (found?.key !== asking && searchError?.key !== asking);
  const failed = searchError?.key === asking ? searchError.text : "";
  const rows = found?.rows ?? [];
  const shown = found?.page ?? 1;
  const from = (shown - 1) * PER_PAGE;
  const searching = q !== "";

  // ── offers ────────────────────────────────────────────────────────────────
  const draftAt = (i: number) => drafts[i] ?? draftOf(items[i]);
  const changedAt = (i: number) => {
    const d = drafts[i];
    const saved = draftOf(items[i]);
    return d !== undefined && (d.offerPrice.trim() !== saved.offerPrice || d.offerFrom !== saved.offerFrom || d.offerUntil !== saved.offerUntil);
  };
  useLeaveGuard(Object.keys(drafts).some((i) => changedAt(Number(i))));

  const set = (i: number, d: Partial<Draft>) => setDrafts((all) => ({ ...all, [i]: { ...(all[i] ?? draftOf(items[i])), ...d } }));

  /** Puts the list with this row's offer on the website */
  const publish = async (i: number, d: Draft) => {
    const next = items.map((x, j) => (j === i ? { ...x, ...d } : x));
    const r = await send("PUT", `/api/studio/entries/${KEY}`, { ...value, items: next });
    if (r.ok) {
      setValue((v) => ({ ...v, items: next }));
      setDrafts((all) => Object.fromEntries(Object.entries(all).filter(([k]) => Number(k) !== i)));
      setErrors((e) => ({ ...e, [i]: "" }));
      setVersion((n) => n + 1); // the rows on the screen are asked for again
      router.refresh();
    } else {
      const f = r.fields ?? {};
      setErrors((e) => ({ ...e, [i]: f[`items.${i}.offerPrice`] ?? f[`items.${i}.offerFrom`] ?? f[`items.${i}.offerUntil`] ?? r.error }));
    }
    return r;
  };

  const save = async (i: number) => {
    const d = draftAt(i);
    const clean = { offerPrice: d.offerPrice.trim(), offerFrom: d.offerFrom, offerUntil: d.offerUntil };
    if ((clean.offerFrom || clean.offerUntil) && !clean.offerPrice) return setErrors((e) => ({ ...e, [i]: "Add the offer price, or clear the dates" }));
    if (clean.offerFrom && clean.offerUntil && clean.offerFrom > clean.offerUntil) return setErrors((e) => ({ ...e, [i]: "The offer starts after it ends" }));
    setBusy(i);
    const r = await publish(i, clean);
    setBusy(null);
    if (r.ok) toast.success(clean.offerPrice ? `Offer saved on “${items[i].title}”` : `Offer removed from “${items[i].title}”`, "It is on the website now.");
  };

  const remove = async (i: number) => {
    setBusy(i);
    const done = await confirmAndRun({
      title: "Remove this offer?",
      text: `“${items[i].title}” will show its usual price again.`,
      confirm: "Yes, remove it",
      danger: true,
      run: () => publish(i, { offerPrice: "", offerFrom: "", offerUntil: "" }),
    });
    setBusy(null);
    if (done) toast.success(`Offer removed from “${items[i].title}”`);
  };

  const now = today();
  return (
    <>
      <div className="relative mb-5 w-full sm:max-w-sm">
        <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-(--mute)" />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
          placeholder="Search by name, address or summary"
          aria-label="Search services"
          className={`${INPUT} pl-10! pr-10!`}
        />
        {loading && (
          <span
            role="status"
            aria-label="Searching"
            className="absolute right-3.5 top-1/2 size-4 -translate-y-1/2 animate-spin rounded-full border-2 border-(--rule) border-t-(--accent)"
          />
        )}
      </div>

      <div className={`transition-opacity ${loading && found ? "opacity-60" : ""}`} aria-busy={loading}>
        {failed ? (
          <div className={`${CARD} flex flex-wrap items-center justify-center gap-3 p-8 text-center`}>
            <Note text={failed} bad />
            <button type="button" className={LINE} onClick={() => setVersion((n) => n + 1)}>
              <Icon name="refresh" className="size-4" /> Try again
            </button>
          </div>
        ) : !found ? (
          <CardSkeleton count={4} />
        ) : rows.length ? (
          <ul className="space-y-3">
            {rows.map(({ index: i }) => {
              const item = items[i] ?? rows.find((r) => r.index === i)!.item; // the list as saved here is the newest
              const d = draftAt(i);
              const price = priceOf({ price: String(item.price ?? ""), priceUnit: String(item.priceUnit ?? "hour") });
              const saved = offerOf({ price: String(item.price ?? ""), priceUnit: String(item.priceUnit ?? "hour"), offerPrice: String(item.offerPrice ?? ""), offerFrom: String(item.offerFrom ?? ""), offerUntil: String(item.offerUntil ?? "") });
              const ended = saved?.until && saved.until < now;
              const waiting = saved?.from && saved.from > now; // saved, not on the website until its first day
              const photo = (item.photos as string[])[0];
              return (
                <li key={`${i}-${item.slug}`} className={`${CARD} grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end`}>
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="relative block h-14 w-20 shrink-0 overflow-hidden rounded-[0.6rem] bg-ink/6">
                      {photo && <Image src={photo} alt="" fill sizes="5rem" className="object-cover" />}
                    </span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium">{String(item.title)}</span>
                        {saved &&
                          (ended ? (
                            <Badge tone="calm">Ended</Badge>
                          ) : waiting ? (
                            <Badge tone="calm">Starts {dayName(saved.from)} · {saved.off}% off</Badge>
                          ) : (
                            <Badge tone="good">Offer on · {saved.off}% off</Badge>
                          ))}
                      </p>
                      <p className="mt-0.5 text-[0.8125rem] text-(--mute)">{price ? `Usual price ${price.amount} ${price.per}` : "No price: add one on the Services page first"}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-end gap-3">
                    <label className="w-28">
                      <span className={LABEL}>Discount</span>
                      <span className="relative mt-1.5 block">
                        <input
                          inputMode="decimal"
                          value={d.percent ?? (price ? percentOf(price.value, d.offerPrice.trim()) : "")}
                          // the % fills the offer price: 20% off AED 500 is AED 400
                          onChange={(e) => {
                            const percent = e.target.value.replace(/[^\d.]/g, ""); // digits and a dot only
                            set(i, { percent, offerPrice: price ? priceFor(price.value, percent) : "" });
                          }}
                          onBlur={() => set(i, { percent: undefined })}
                          placeholder={price ? "e.g. 20" : ""}
                          disabled={!price || busy === i}
                          aria-label="Discount in percent"
                          className={`${INPUT} pr-8!`}
                        />
                        <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-(--mute)">%</span>
                      </span>
                    </label>
                    <label className="w-36">
                      <span className={LABEL}>Offer price (AED)</span>
                      <input
                        inputMode="numeric"
                        value={d.offerPrice}
                        // the price fills the %: it is worked out from it while the % box is not being typed in
                        onChange={(e) => set(i, { offerPrice: e.target.value, percent: undefined })}
                        placeholder={price ? "e.g. 399" : ""}
                        disabled={!price || busy === i}
                        aria-invalid={!!errors[i]}
                        className={`${INPUT} mt-1.5`}
                      />
                    </label>
                    <label className="w-44">
                      <span className={LABEL}>Starts on (optional)</span>
                      <input
                        type="date"
                        value={d.offerFrom}
                        min={now}
                        max={d.offerUntil || undefined}
                        onChange={(e) => set(i, { offerFrom: e.target.value })}
                        disabled={!price || busy === i}
                        className={`${INPUT} mt-1.5`}
                      />
                    </label>
                    <label className="w-44">
                      <span className={LABEL}>Ends on (optional)</span>
                      <input
                        type="date"
                        value={d.offerUntil}
                        min={d.offerFrom && d.offerFrom > now ? d.offerFrom : now}
                        onChange={(e) => set(i, { offerUntil: e.target.value })}
                        disabled={!price || busy === i}
                        className={`${INPUT} mt-1.5`}
                      />
                    </label>
                    <button type="button" className={NAVY} onClick={() => save(i)} disabled={!price || !changedAt(i) || busy !== null}>
                      {busy === i ? "Saving…" : "Save"}
                    </button>
                    {saved && (
                      <button type="button" className={LINE} onClick={() => remove(i)} disabled={busy !== null} title="Remove the offer">
                        <Icon name="trash" className="size-4" /> Remove
                      </button>
                    )}
                  </div>
                  {(() => {
                    // what visitors will see, worked out as it is typed
                    const typed = Number(d.offerPrice.trim());
                    if (!price || !changedAt(i) || !d.offerPrice.trim() || !Number.isFinite(typed) || typed <= 0) return null;
                    if (typed >= price.value) return <p className="text-[0.8125rem] text-[#a52a2a] lg:col-span-2">The offer must be lower than the usual price ({price.amount}).</p>;
                    return (
                      <p className="text-[0.875rem] lg:col-span-2">
                        Visitors will see <strong>AED {aed.format(typed)}</strong> {price.per} <s className="text-(--mute)">{price.amount}</s>: they save AED {aed.format(price.value - typed)} ({percentOf(price.value, String(typed))}% off)
                        {d.offerFrom && d.offerFrom > now ? `, from ${dayName(d.offerFrom)}` : ""}
                        {d.offerUntil ? ` until ${dayName(d.offerUntil)}` : ""}.
                      </p>
                    );
                  })()}
                  {errors[i] && (
                    <div className="lg:col-span-2">
                      <Note text={errors[i]} bad />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={`${CARD} p-8 text-center text-(--mute)`}>{searching ? "No service matches your search." : "No services yet. Add one on the Services page first."}</p>
        )}
      </div>

      {found && !failed && (
        <Pager
          page={loading && !typing ? page : shown}
          pages={found.pages}
          onPage={setPage}
          label="Pages of services"
          summary={found.total ? `${from + 1}–${from + rows.length} of ${found.total} services${searching ? ` found (${found.all} in all)` : ""}` : undefined}
        />
      )}
    </>
  );
}
