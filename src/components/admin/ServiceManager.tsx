"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { alertBox, askToClose, confirmAndRun, toast } from "@/lib/notify";
import { blankItem, FieldInput, type Errors, type Value } from "@/components/studio/Fields";
import { useMedia } from "@/components/studio/media";
import { addPendingBoats, BoatsField } from "@/components/studio/Boats";
import { CARD_GRID, CardSkeleton, ItemCard } from "@/components/studio/ItemCard";
import Pager from "@/components/studio/Pager";
import type { BoatRow } from "@/lib/boats";
import { CARD, GOLD, Icon, ICON_BTN, INPUT, LABEL, LINE, Modal, NAVY, Note } from "@/components/studio/ui";
import { send } from "@/lib/studio/client";
import type { Field } from "@/lib/studio/fields";
import { priceOf } from "@/lib/services";

// The admin's list of services: a table to find, order and delete them, and a form in a window to add or change one.
// Every change is put on the website at once (the admin's PUT publishes the whole list).

const KEY = "services.items";
const PER_PAGE = 8; // the same as the search API
/** What Google shows: edited in the SEO studio only. The admin's saves keep the values as they are. */
const SEO_ONLY = new Set(["seoTitle", "seoDescription"]);
/** Not in the form: the address (slug) of a new service is made from its name, and an existing one keeps its own */
/** The offer is set on the Offers page; saving the form keeps it as it is */
const HIDDEN = new Set([...SEO_ONLY, "slug", "offerPrice", "offerFrom", "offerUntil"]);
const WAIT = 350; // ms after the last key press before searching
const TIMEOUT = 8000; // ms before a search is given up

type Row = { index: number; item: Value };
type Found = { key: string; rows: Row[]; total: number; all: number; page: number; pages: number };

/** The value, once it has stopped changing for `ms` */
function useDebounced<T>(value: T, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}


/** yacht-rental from "Yacht Rental!" */
const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

/** The pictures of one service whose alt text was typed in the form and not saved yet */
const photosOf = (item: Value) => [...new Set((item.photos as string[]).filter(Boolean))];

type Editing = { index: number; item: Value; isNew: boolean; slugTouched: boolean };

/** The boats of a service, from the server */
async function boatsOf(slug: string) {
  const r = await send<BoatRow[]>("GET", `/api/studio/boats?service=${encodeURIComponent(slug)}`);
  return r.ok ? r.data : [];
}
/**
 * The address of a service changed: its boats follow it. They are looked up before the save, because saving a new
 * address makes a new service row and the old one's boats are left under no service. Returns how many failed.
 */
async function moveBoats(boats: BoatRow[], to: string) {
  const results = await Promise.all(boats.map((b) => send("PATCH", `/api/studio/boats/${b.id}`, { serviceSlug: to })));
  return results.filter((r) => !r.ok).length;
}

export default function ServiceManager({ fields, initial }: { fields: Field[]; initial: Value }) {
  const router = useRouter();
  const media = useMedia();
  const list = fields.find((f) => f.key === "items")!;
  const of = list.of!;
  const [value, setValue] = useState(initial);
  const items = value.items as Value[];
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  /** boats added in the form of a new service: added under it once it is saved */
  const [pendingBoats, setPendingBoats] = useState<BoatRow[]>([]);

  // ── search, on the server ─────────────────────────────────────────────────
  // Typing waits until the keys stop (debounce); a newer search aborts the one still on its way, and a search that
  // takes longer than TIMEOUT is given up. `version` asks again after a change was saved.
  const [version, setVersion] = useState(0);
  const [found, setFound] = useState<Found | null>(null);
  const [searchError, setSearchError] = useState<{ key: string; text: string } | null>(null);
  const q = useDebounced(query.trim(), WAIT);
  const asking = `${q}|${page}|${version}`;

  // pages already asked for, by key: going back to one shows it at once; the pages next to the shown one are fetched
  // ahead, so the arrows do not wait for the server either. Saving a change bumps `version`, which leaves them all behind.
  const known = useRef(new Map<string, Found>());

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT)]);
    const keyOf = (n: number) => `${q}|${n}|${version}`;
    const ask = async (n: number, on: AbortSignal) => {
      const params = new URLSearchParams({ page: String(n) });
      if (q) params.set("q", q);
      const response = await fetch(`/api/studio/services?${params}`, { signal: on });
      const json = await response.json();
      if (!response.ok) throw new Error(json?.error ?? "Search failed");
      const result: Found = { key: keyOf(n), ...json };
      known.current.set(result.key, result);
      return result;
    };
    const ahead = (result: Found) => {
      for (const n of [result.page + 1, result.page - 1])
        if (n >= 1 && n <= result.pages && !known.current.has(keyOf(n))) ask(n, controller.signal).catch(() => {});
    };
    (async () => {
      try {
        const result = known.current.get(asking) ?? (await ask(page, signal));
        setFound({ ...result, key: asking });
        setSearchError(null);
        ahead(result);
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
  /** the page asked for is marked at once, before its services have come */
  const marked = loading && !typing && found ? page : shown;
  const pages = found?.pages ?? 1;
  const from = (shown - 1) * PER_PAGE;
  const searching = q !== "";

  /** Puts the list on the website; the answer of the server, for the caller to show */
  const publish = async (next: Value[]) => {
    const r = await send("PUT", `/api/studio/entries/${KEY}`, { ...value, items: next });
    if (r.ok) {
      setValue((v) => ({ ...v, items: next }));
      setVersion((n) => n + 1); // the list on the screen is asked for again
      router.refresh();
    }
    return r;
  };

  const fail = (error: string) => alertBox("error", "Not saved", error);

  // ── add and change ────────────────────────────────────────────────────────

  const open = (index: number | null) => {
    setErrors({});
    setProblem("");
    setPendingBoats([]);
    setEditing(
      index === null
        ? { index: items.length, item: blankItem(list), isNew: true, slugTouched: false }
        : { index, item: structuredClone(items[index]), isNew: false, slugTouched: true },
    );
  };

  const changed =
    editing !== null && (JSON.stringify(editing.item) !== JSON.stringify(editing.isNew ? blankItem(list) : items[editing.index]) || pendingBoats.length > 0);

  const close = async () => {
    if (busy) return;
    // lib/notify opens the question inside the window, so it is not hidden behind it
    if (!(await askToClose(changed, "Your changes to this service will be lost."))) return;
    setEditing(null);
  };

  const setField = (key: string, v: unknown) =>
    setEditing((e) => {
      if (!e) return e;
      const item = { ...e.item, [key]: v };
      // a new service gets its address from its name, until the address is typed by hand
      if (key === "title" && e.isNew && !e.slugTouched) item.slug = slugify(String(v));
      return { ...e, item, slugTouched: e.slugTouched || key === "slug" };
    });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const { index, item, isNew } = editing;
    const slug = String(item.slug ?? "");
    if (items.some((other, i) => i !== index && other.slug === slug)) {
      setErrors({ [`items.${index}.title`]: "Another service has this name (or the same web address)" });
      setProblem("Some fields need another look");
      return;
    }
    setBusy(true);
    const before = isNew ? slug : String(items[index].slug);
    const moving = before !== slug ? await boatsOf(before) : []; // before the save: afterwards they are under no service
    const next = isNew ? [...items, item] : items.map((x, i) => (i === index ? item : x));
    const r = await publish(next);
    if (!r.ok) {
      setBusy(false);
      // the address is not in the form: a problem with it is shown under the name it is made from
      const fields = { ...(r.fields ?? {}) };
      const slugError = fields[`items.${index}.slug`];
      if (slugError && !fields[`items.${index}.title`]) fields[`items.${index}.title`] = `Web address: ${slugError}`;
      // so is the offer (set on the Offers page): a price at or under it is refused
      if (fields[`items.${index}.offerPrice`] && !fields[`items.${index}.price`])
        fields[`items.${index}.price`] = "This service has an offer at this price or higher. Change or remove it on the Offers page first.";
      setErrors(fields);
      setProblem(r.error);
      return;
    }
    // alt text typed under the photos of this service
    const alts = media ? photosOf(item).filter((p) => media.typed[p] !== undefined && media.of(p) && media.typed[p].trim() !== media.of(p)!.alt) : [];
    for (const p of alts) await send("PATCH", `/api/studio/media/${media!.of(p)!.id}`, { alt: media!.typed[p] });
    if (alts.length) media!.forget(alts);
    // its boats: those added in the form of a new service, or all of them when the address changed
    let boatsFailed = 0;
    if (isNew && pendingBoats.length) boatsFailed = await addPendingBoats(slug, pendingBoats);
    if (moving.length) boatsFailed += await moveBoats(moving, slug);
    setPendingBoats([]);
    setBusy(false);
    setEditing(null);
    if (isNew) {
      setQuery("");
      setPage(Math.ceil(next.length / PER_PAGE)); // where the new one is
    }
    toast.success(isNew ? `“${item.title}” added` : `“${item.title}” updated`, "It is on the website now.");
    if (boatsFailed) toast.warning(`${boatsFailed} boat${boatsFailed === 1 ? "" : "s"} not saved`, "Check them on the Boats page.");
  };

  // ── delete and order ──────────────────────────────────────────────────────

  const remove = async (index: number) => {
    const name = String(items[index].title || "this service");
    const done = await confirmAndRun({
      title: "Delete this service?",
      text: `“${name}” and its page will be removed from the website. Old links to it will stop working. Its boats are kept, under no service: move them to another service on the Boats page.`,
      confirm: "Yes, delete it",
      danger: true,
      run: () => publish(items.filter((_, i) => i !== index)), // the database unlinks its boats (serviceId → NULL)
    });
    if (done) toast.success(`“${name}” deleted`);
  };

  const moveTo = async (index: number, to: number) => {
    const next = [...items];
    next.splice(to, 0, ...next.splice(index, 1));
    setBusy(true);
    const r = await publish(next);
    setBusy(false);
    if (!r.ok) return fail(r.error);
    if (Math.floor(to / PER_PAGE) + 1 !== shown) setPage(Math.floor(to / PER_PAGE) + 1); // follow it to the next page
    toast.success("Order saved");
  };

  // ── view ──────────────────────────────────────────────────────────────────

  const at = editing ? `items.${editing.index}` : "";
  const half = (f: Field) => ["captain", "crew", "price", "priceUnit"].includes(f.key);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-sm">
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
        <button type="button" className={`${GOLD} max-sm:w-full`} onClick={() => open(null)} disabled={items.length >= (list.maxItems ?? 50)}>
          <Icon name="plus" className="size-4" /> Add a service
        </button>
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
          <CardSkeleton count={PER_PAGE} />
        ) : rows.length ? (
          <ul className={CARD_GRID}>
            {rows.map(({ item, index }) => {
              const photo = (item.photos as string[])[0];
              const title = String(item.title) || "Untitled service";
              const price = priceOf({ price: String(item.price ?? ""), priceUnit: String(item.priceUnit ?? "hour") });
              return (
                <ItemCard
                  key={`${index}-${item.slug}`}
                  title={title}
                  onOpen={() => open(index)}
                  number={index + 1}
                  cover={
                    photo ? (
                      <Image src={photo} alt="" fill sizes="(min-width: 1280px) 22rem, (min-width: 640px) 45vw, 100vw" className="object-cover transition-[scale] duration-500 group-hover:scale-[1.03]" />
                    ) : (
                      <Icon name="image" className="absolute inset-0 m-auto size-6 text-(--mute)" />
                    )
                  }
                  tags={
                    price ? (
                      <span className="rounded-full bg-white/90 px-2 py-0.5 text-[0.75rem] font-medium text-[#33424f]">
                        {price.amount} {price.per}
                      </span>
                    ) : null
                  }
                  actions={
                    <>
                      {!searching && (
                        <>
                          <button type="button" className={ICON_BTN} disabled={busy || index === 0} onClick={() => moveTo(index, index - 1)} aria-label={`Move ${title} earlier`} title="Move earlier">
                            <Icon name="arrow" className="size-4 rotate-180" />
                          </button>
                          <button
                            type="button"
                            className={ICON_BTN}
                            disabled={busy || index === items.length - 1}
                            onClick={() => moveTo(index, index + 1)}
                            aria-label={`Move ${title} later`}
                            title="Move later"
                          >
                            <Icon name="arrow" className="size-4" />
                          </button>
                        </>
                      )}
                      <button type="button" className={`${ICON_BTN} ml-auto`} onClick={() => open(index)} aria-label={`Edit ${title}`} title="Edit">
                        <Icon name="pen" className="size-4" />
                      </button>
                      <button
                        type="button"
                        className={`${ICON_BTN} hover:bg-[#a52a2a]/10! hover:text-[#a52a2a]!`}
                        disabled={busy || items.length <= (list.minItems ?? 0)}
                        onClick={() => remove(index)}
                        aria-label={`Delete ${title}`}
                        title="Delete"
                      >
                        <Icon name="trash" className="size-4" />
                      </button>
                    </>
                  }
                >
                  <p className="mt-1 line-clamp-2 text-[0.8125rem] leading-snug text-(--mute)">{String(item.summary)}</p>
                  <a
                    href={`/services/${item.slug}`}
                    target="_blank"
                    className="mt-1.5 flex max-w-full items-center gap-1 text-[0.8125rem] text-(--accent) underline-offset-4 hover:underline"
                  >
                    <span className="truncate">/services/{String(item.slug)}</span> <Icon name="link" className="size-3 shrink-0" />
                  </a>
                </ItemCard>
              );
            })}
          </ul>
        ) : (
          <p className={`${CARD} p-8 text-center text-(--mute)`}>{searching ? "No service matches your search." : "No services yet."}</p>
        )}
      </div>

      {found && !failed && (
        <Pager
          page={marked}
          pages={pages}
          onPage={setPage}
          label="Pages of services"
          summary={found.total ? `${from + 1}–${from + rows.length} of ${found.total} services${searching ? ` found (${found.all} in all)` : ""}` : undefined}
        />
      )}

      {editing && (
        <Modal wide title={editing.isNew ? "Add a service" : `Edit “${String(items[editing.index].title)}”`} onClose={close}>
          <form onSubmit={save} className="space-y-6">
            <div className="grid gap-x-5 gap-y-6 sm:grid-cols-2">
              {of.filter((f) => !HIDDEN.has(f.key)).map((f) => (
                <div key={f.key} className={half(f) ? "" : "sm:col-span-2"}>
                  <FieldInput field={f} value={editing.item[f.key]} onChange={(v) => setField(f.key, v)} errors={errors} path={`${at}.${f.key}`} />
                </div>
              ))}
            </div>
            <section aria-labelledby="service-boats" className="border-t border-(--rule) pt-6">
              <h3 id="service-boats" className={LABEL}>
                Boats
              </h3>
              <p className="mb-3 mt-0.5 text-[0.8125rem] text-(--mute)">
                {editing.isNew
                  ? "Pick boats from the list, or add a new one. They are saved with the service."
                  : "Pick boats from the list, or add a new one. Changes here are saved at once; only Available boats are on the website."}
              </p>
              <BoatsField
                slug={editing.isNew ? null : String(items[editing.index].slug)}
                title={String(editing.item.title || "")}
                services={items.map((s) => ({ slug: String(s.slug), title: String(s.title) }))}
                pending={pendingBoats}
                setPending={setPendingBoats}
              />
            </section>
            <div className="sticky -bottom-6 -mx-6 -mb-6 flex flex-wrap items-center gap-3 border-t border-(--rule) bg-white px-6 py-4">
              <Note text={problem} bad />
              <button type="button" className={`${LINE} ml-auto`} onClick={close} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className={NAVY} disabled={busy || (!editing.isNew && !changed)}>
                {busy ? "Saving…" : editing.isNew ? "Add service" : "Save changes"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
