"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { Shimmer } from "@/components/Shimmer";
import { BOAT_STATUS_HINT, BOAT_STATUS_LABEL, BOAT_STATUSES, isOnWebsite, type BoatRow, type BoatStatus } from "@/lib/boats";
import { askToClose, confirmAction, confirmAndRun, toast } from "@/lib/notify";
import { send, type Result } from "@/lib/studio/client";
import type { Field } from "@/lib/studio/fields";
import { FieldInput } from "./Fields";
import { CARD_ROW, ItemCard, usePages } from "./ItemCard";
import Pager from "./Pager";
import { ImageField } from "./ImagePicker";
import { Badge, Icon, ICON_BTN, INPUT, LABEL, LINE, Modal, NAVY, Note, SQUARE } from "./ui";

// The boats of one service, used on the Boats page and inside the form of a service:
// - BoatList: the rows (status, order, edit, delete) and "Add a boat"
// - BoatForm: the window to add or change one
// - BoatsField: BoatList for the service form; a new service keeps its boats here until the service is saved

export type Service = { slug: string; title: string };
/** Where the boats of a deleted service are listed: they are under no service until moved */
export const NO_SERVICE: Service = { slug: "", title: "No service" };
export type BoatDraft = Omit<BoatRow, "id" | "sortOrder"> & { id?: string };
type Errors = Record<string, string>;

const TONE: Record<BoatStatus, "good" | "warn" | "calm"> = { AVAILABLE: "good", BOOKED: "warn", MAINTENANCE: "warn", HIDDEN: "calm" };
const aed = new Intl.NumberFormat("en-AE");

export const blankBoat = (serviceSlug: string): BoatDraft => ({
  serviceSlug,
  name: "",
  description: "",
  photo: "",
  photos: [],
  length: "",
  capacity: 0,
  pricePerHour: 0,
  status: "AVAILABLE",
});

/** 48 ft · 12 guests · AED 650 / hour */
const factsOf = (b: Pick<BoatRow, "length" | "capacity" | "pricePerHour">) =>
  [b.length, b.capacity ? `${b.capacity} guests` : "", b.pricePerHour ? `AED ${aed.format(b.pricePerHour)} / hour` : ""].filter(Boolean).join(" · ");

/** A boat not saved yet (in the form of a new service) has an id of its own, never sent */
const LOCAL = "local-";

// The photos of a boat are one list, kept as before: the cover first, then the others. The form shows them apart.
const MOST_PHOTOS = 10;
const MORE: Field = {
  key: "more",
  label: "More photos",
  type: "images",
  minItems: 0,
  maxItems: MOST_PHOTOS - 1,
  hint: "Shown in the gallery of the boat after the cover, in this order. Use the arrows to change it.",
};
/** errors of the server name the whole list (photos.3): those of the other photos, named as in the form (more.2) */
const moreErrors = (errors: Errors): Errors =>
  Object.fromEntries(
    Object.entries(errors).flatMap(([k, v]) => {
      const n = /^photos\.(\d+)$/.exec(k);
      return n && Number(n[1]) > 0 ? [[`more.${Number(n[1]) - 1}`, v]] : [];
    }),
  );

/** What the server takes: `photo` is worked out there, from the photos */
const toSend = ({ serviceSlug, name, description, photos, length, capacity, pricePerHour, status }: Omit<BoatDraft, "id">) => ({
  serviceSlug,
  name,
  description,
  photos,
  length,
  capacity,
  pricePerHour,
  status,
});
const isLocal = (id: string) => id.startsWith(LOCAL);

/** Adds a boat or saves the changes to one. Where the boat then goes in the list is the list's own doing. */
export const sendBoat = ({ id, ...data }: BoatDraft) => send<BoatRow>(id ? "PATCH" : "POST", `/api/studio/boats${id ? `/${id}` : ""}`, toSend(data));

// ── the window ──────────────────────────────────────────────────────────────

export function BoatForm({
  initial,
  services,
  heading,
  onSave,
  onClose,
}: {
  initial: BoatDraft;
  /** given: the boat can be moved to another service */
  services?: Service[];
  heading: string;
  onSave: (draft: BoatDraft) => Promise<Result<unknown>>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = <K extends keyof BoatDraft>(key: K, v: BoatDraft[K]) => setDraft((d) => ({ ...d, [key]: v }));
  // the cover and the other photos, as the form shows them; rows not chosen yet ("") stay until it is saved
  const [cover, setCover] = useState(initial.photos[0] ?? "");
  const [more, setMore] = useState(initial.photos.slice(1));
  const setPhotos = (c: string, m: string[]) => {
    setCover(c);
    setMore(m);
    const photos = [c, ...m].filter(Boolean);
    setDraft((d) => ({ ...d, photos, photo: photos[0] ?? "" }));
  };

  const close = async () => {
    if (busy) return;
    if (!(await askToClose(changed, "Your changes to this boat will be lost."))) return;
    onClose();
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // it may sit inside the form of a service
    setBusy(true);
    const r = await onSave(draft);
    setBusy(false);
    if (!r.ok) {
      setErrors(r.fields ?? {});
      toast.error("Not saved", r.error);
    }
  };

  return (
    <Modal title={heading} onClose={close} wide>
      <form onSubmit={save} className="grid gap-5 sm:grid-cols-2" noValidate>
        <Text label="Name" error={errors.name} wide={!services}>
          <input value={draft.name} onChange={(e) => set("name", e.target.value)} maxLength={120} required aria-invalid={!!errors.name} className={INPUT} autoFocus />
        </Text>
        {services && (
          <Text label="Service" error={errors.serviceSlug} hint="The category it is listed under">
            <select value={draft.serviceSlug} onChange={(e) => set("serviceSlug", e.target.value)} className={INPUT}>
              {!draft.serviceSlug && (
                <option value="" disabled>
                  Choose a service
                </option>
              )}
              {services.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.title}
                </option>
              ))}
            </select>
          </Text>
        )}
        <Text label="Status" error={errors.status} hint={BOAT_STATUS_HINT[draft.status]}>
          <select value={draft.status} onChange={(e) => set("status", e.target.value as BoatStatus)} className={INPUT}>
            {BOAT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {BOAT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Text>
        <Text label="Length" error={errors.length} hint="Like 48 ft">
          <input value={draft.length} onChange={(e) => set("length", e.target.value)} maxLength={40} className={INPUT} />
        </Text>
        <Text label="Guests" error={errors.capacity} hint="0: not shown">
          <input type="number" min={0} max={500} value={draft.capacity} onChange={(e) => set("capacity", Number(e.target.value))} className={INPUT} />
        </Text>
        <Text label="Price per hour (AED)" error={errors.pricePerHour} hint="0: “Ask for the price”" wide={!!services}>
          <input type="number" min={0} value={draft.pricePerHour} onChange={(e) => set("pricePerHour", Number(e.target.value))} className={INPUT} />
        </Text>
        <div className="col-span-full">
          <p className={LABEL}>Cover photo</p>
          <p className="mt-0.5 text-[0.8125rem] text-(--mute)">
            The main photo: on the card of the boat, in “Choose your boat” and first in its gallery.
          </p>
          <div className="mt-2">
            <ImageField value={cover} onChange={(p) => setPhotos(p, more)} invalid={!!(errors.photos || errors["photos.0"])} />
          </div>
          {(errors["photos.0"] || errors.photos) && <p className="mt-1 text-[0.8125rem] text-[#a52a2a]">{errors["photos.0"] || errors.photos}</p>}
          {!cover && more.some(Boolean) && <p className="mt-1 text-[0.8125rem] text-[#7a4d00]">Add a cover photo, or the first of the photos below is used.</p>}
        </div>
        <div className="col-span-full">
          <FieldInput field={MORE} value={more} onChange={(v) => setPhotos(cover, v as string[])} errors={moreErrors(errors)} path="more" />
        </div>
        <Text label="Description" error={errors.description} wide>
          <textarea rows={3} value={draft.description} onChange={(e) => set("description", e.target.value)} maxLength={1000} className={INPUT} />
        </Text>
        <div className="col-span-full flex flex-wrap items-center justify-end gap-3 border-t border-(--rule) pt-5">
          <button type="button" className={LINE} onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={NAVY} disabled={busy || (!!draft.id && !changed)}>
            {busy ? "Saving…" : draft.id ? "Save changes" : "Add boat"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** One field with its label; `group` for a field of several buttons, which a <label> would click on its own */
function Text({ label, error, hint, wide, group, children }: { label: string; error?: string; hint?: string; wide?: boolean; group?: boolean; children: React.ReactNode }) {
  const Box = group ? "div" : "label";
  return (
    <Box className={`block ${wide ? "col-span-full" : ""}`}>
      <span className={`${LABEL} mb-1.5 block`}>{label}</span>
      {children}
      {(error || hint) && <span className={`mt-1.5 block text-[0.8125rem] ${error ? "text-[#a52a2a]" : "text-(--mute)"}`}>{error ?? hint}</span>}
    </Box>
  );
}

// ── the rows ────────────────────────────────────────────────────────────────

/**
 * The boats of one service. Live (the default): every change is sent at once and is on the website.
 * `local`: nothing is sent; the changes stay in `boats` for whoever saves them later (a service not saved yet).
 */
export function BoatList({
  service,
  boats,
  setBoats,
  services,
  local,
  onMoved,
  only,
  choices,
  header,
  add = true,
}: {
  service: Service;
  boats: BoatRow[];
  setBoats: (update: (all: BoatRow[]) => BoatRow[]) => void;
  services?: Service[];
  local?: boolean;
  /** a boat was moved to another service */
  onMoved?: (slug: string) => void;
  /** only the boats with this status (a list by status): no ordering, no adding */
  only?: BoatStatus;
  /** given: "Add a boat" is a dropdown of these boats (from other services), and a new one */
  choices?: { boats: BoatRow[]; services: Service[]; onPick: (boat: BoatRow) => void };
  /** given: a line above the cards, with "Add a boat" at its right instead of below them */
  header?: React.ReactNode;
  /** false: the page has its own "Add a boat" above every list, so this one shows none */
  add?: boolean;
}) {
  const [editing, setEditing] = useState<BoatDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = boats.filter((b) => b.serviceSlug === service.slug && (!only || b.status === only)).sort((a, b) => a.sortOrder - b.sortOrder);
  const paged = usePages(shown, 6);
  const put = (boat: BoatRow) => setBoats((all) => (all.some((b) => b.id === boat.id) ? all.map((b) => (b.id === boat.id ? boat : b)) : [...all, boat]));

  const save = async ({ id, ...data }: BoatDraft): Promise<Result<unknown>> => {
    if (local) {
      if (!data.name.trim()) return { ok: false, error: "Some fields need another look", fields: { name: "This is required" } };
      const row = { ...data, photo: data.photos[0] ?? "", id: id ?? `${LOCAL}${crypto.randomUUID()}`, sortOrder: id ? shown.find((b) => b.id === id)!.sortOrder : shown.length };
      put(row);
      setEditing(null);
      return { ok: true, data: row };
    }
    const r = await sendBoat({ id, ...data });
    if (!r.ok) return r;
    put(r.data);
    setEditing(null);
    if (r.data.serviceSlug !== service.slug) onMoved?.(r.data.serviceSlug);
    toast.success(id ? `“${r.data.name}” updated` : `“${r.data.name}” added`, isOnWebsite(r.data.status) ? "It is on the website now." : `${BOAT_STATUS_LABEL[r.data.status]}: not shown on the website.`);
    return r;
  };

  const setStatus = async (boat: BoatRow, status: BoatStatus) => {
    put({ ...boat, status }); // at once; put back if it fails
    if (local) return;
    const r = await send<BoatRow>("PATCH", `/api/studio/boats/${boat.id}`, { status });
    if (!r.ok) {
      put(boat);
      return toast.error("Status not changed", r.error);
    }
    put(r.data);
    toast.success(`${boat.name}: ${BOAT_STATUS_LABEL[status]}`, isOnWebsite(status) ? "Shown on the website." : "Not shown on the website.");
  };

  const move = async (index: number, to: number) => {
    const next = [...shown];
    next.splice(to, 0, ...next.splice(index, 1));
    const moved = next.map((b, i) => ({ ...b, sortOrder: i })).filter((b) => shown.find((s) => s.id === b.id)!.sortOrder !== b.sortOrder);
    setBoats((all) => all.map((b) => moved.find((m) => m.id === b.id) ?? b));
    if (local) return;
    setBusy(true);
    const results = await Promise.all(moved.map((b) => send("PATCH", `/api/studio/boats/${b.id}`, { sortOrder: b.sortOrder })));
    setBusy(false);
    const failed = results.find((r) => !r.ok);
    if (failed && !failed.ok) toast.error("Order not saved", failed.error);
    else toast.success("Order saved");
  };

  const remove = async (boat: BoatRow) => {
    const ask = { title: "Delete this boat?", confirm: "Yes, delete it", danger: true };
    if (local) {
      if (!isLocal(boat.id)) return setBoats((all) => all.filter((b) => b.id !== boat.id)); // picked, not new: it stays where it was
      if (await confirmAction({ ...ask, text: `“${boat.name}” will not be added.` })) setBoats((all) => all.filter((b) => b.id !== boat.id));
      return;
    }
    const done = await confirmAndRun({
      ...ask,
      text: `“${boat.name}” will be removed from ${service.title} and from the website. This cannot be undone.`,
      run: () => send("DELETE", `/api/studio/boats/${boat.id}`),
    });
    if (!done) return;
    setBoats((all) => all.filter((b) => b.id !== boat.id));
    toast.success(`“${boat.name}” deleted`);
  };

  const open = (boat?: BoatRow) => setEditing(boat ? { ...boat } : blankBoat(service.slug));

  return (
    <>
      {header && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {header}
          {add && !only && !choices && (
            <button type="button" className={`${LINE} ${SQUARE}`} onClick={() => open()}>
              <Icon name="plus" className="size-4" /> Add a boat
            </button>
          )}
        </div>
      )}
      {shown.length ? (
        <>
          <ul className={CARD_ROW}>
            {paged.rows.map((b, n) => {
              const i = paged.from + n; // its place in the whole list
              return (
                <ItemCard
                  key={b.id}
                  title={b.name}
                  onOpen={() => open(b)}
                  number={only ? undefined : i + 1}
                  dim={!isOnWebsite(b.status)}
                  cover={
                    b.photo ? (
                      <Image src={b.photo} alt="" fill sizes="(min-width: 1280px) 22rem, (min-width: 640px) 45vw, 100vw" className="object-cover transition-[scale] duration-500 group-hover:scale-[1.03]" />
                    ) : (
                      <Icon name="boat" className="absolute inset-0 m-auto size-7 text-(--mute)" />
                    )
                  }
                  tags={
                    <>
                      <Badge tone={TONE[b.status]}>{BOAT_STATUS_LABEL[b.status]}</Badge>
                      {local && <Badge tone="calm">{isLocal(b.id) ? "Added when you save" : "Moved here when you save"}</Badge>}
                    </>
                  }
                  actions={
                    <>
                      <select
                        aria-label={`Status of ${b.name}`}
                        value={b.status}
                        onChange={(e) => setStatus(b, e.target.value as BoatStatus)}
                        // a row of its own: the buttons below always fit on one line, however narrow the card
                        className={`${INPUT} mb-1.5 basis-full py-1.5! text-[0.8125rem]!`}
                      >
                        {BOAT_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {BOAT_STATUS_LABEL[s]}
                          </option>
                        ))}
                      </select>
                      {!only && (
                        <>
                          <button type="button" className={ICON_BTN} aria-label={`Move ${b.name} earlier`} title="Move earlier" disabled={busy || i === 0} onClick={() => move(i, i - 1)}>
                            <Icon name="arrow" className="size-4 rotate-180" />
                          </button>
                          <button
                            type="button"
                            className={ICON_BTN}
                            aria-label={`Move ${b.name} later`}
                            title="Move later"
                            disabled={busy || i === shown.length - 1}
                            onClick={() => move(i, i + 1)}
                          >
                            <Icon name="arrow" className="size-4" />
                          </button>
                        </>
                      )}
                      <button type="button" className={`${ICON_BTN} ml-auto`} aria-label={`Edit ${b.name}`} title="Edit" onClick={() => open(b)}>
                        <Icon name="pen" className="size-4" />
                      </button>
                      <button
                        type="button"
                        className={`${ICON_BTN} hover:bg-[#a52a2a]/10! hover:text-[#a52a2a]!`}
                        aria-label={`Delete ${b.name}`}
                        title="Delete"
                        onClick={() => remove(b)}
                      >
                        <Icon name="trash" className="size-4" />
                      </button>
                    </>
                  }
                >
                  <p className="mt-1 truncate text-[0.8125rem] text-(--mute)">{factsOf(b) || "No details yet"}</p>
                </ItemCard>
              );
            })}
          </ul>
          <Pager
            page={paged.page}
            pages={paged.pages}
            onPage={paged.setPage}
            label={`Pages of the boats of ${service.title || "this service"}`}
            summary={`${paged.from + 1}–${paged.from + paged.rows.length} of ${shown.length} boats`}
          />
        </>
      ) : (
        <p className="flex items-center justify-center gap-2.5 rounded-[0.9rem] border border-(--rule) bg-white px-5 py-5 text-center text-[0.9375rem] text-(--mute)">
          <Icon name="boat" className="size-5 opacity-60" />
          {only ? `No ${BOAT_STATUS_LABEL[only].toLowerCase()} boats under ${service.title} now.` : choices ? "No boats yet. Choose one below, or add a new one." : `No boats under ${service.title || "this service"} yet.`}
        </p>
      )}
      {add && !only && !choices && !header && (
        <button type="button" className={`${LINE} ${SQUARE} mt-3`} onClick={() => open()}>
          <Icon name="plus" className="size-4" /> Add a boat
        </button>
      )}
      {!only && choices && (
        <BoatPicker
          boats={choices.boats}
          services={choices.services.filter((sv) => sv.slug !== service.slug)}
          label={shown.length ? "Add another boat" : "Choose a boat"}
          onPick={choices.onPick}
          onNew={() => open()}
        />
      )}
      {editing && (
        <BoatForm
          initial={editing}
          services={services}
          heading={editing.id ? `Edit ${editing.name || "boat"}` : `Add a boat to ${service.title || "this service"}`}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

// ── in the form of a service ────────────────────────────────────────────────

// ── the picker: a dropdown of boats with photos, searchable ─────────────────

/**
 * A button that opens a panel under it (in the page, so a window around it never cuts it off): a search box, the boats
 * under their service with photo, details and status, and "Add a new boat". Arrow keys, Enter and Escape work.
 */
function BoatPicker({
  boats,
  services,
  label,
  onPick,
  onNew,
}: {
  boats: BoatRow[];
  services: Service[];
  label: string;
  onPick: (boat: BoatRow) => void;
  onNew: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const id = useId();

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const groups = (boats.some((b) => !b.serviceSlug) ? [...services, NO_SERVICE] : services)
    .map((sv) => ({
      service: sv,
      boats: boats.filter((b) => b.serviceSlug === sv.slug && words.every((w) => `${b.name} ${factsOf(b)} ${sv.title}`.toLowerCase().includes(w))),
    }))
    .filter((g) => g.boats.length);
  // every choice in order, the last one "Add a new boat"
  const items: (BoatRow | "new")[] = [...groups.flatMap((g) => g.boats), "new"];
  const at = Math.min(active, items.length - 1);

  // closed by a click outside
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const show = () => {
    setOpen(true);
    setQ("");
    setActive(0);
    requestAnimationFrame(() => {
      search.current?.focus();
      box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };
  const choose = (item: BoatRow | "new") => {
    setOpen(false);
    if (item === "new") onNew();
    else onPick(item);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((n) => (Math.min(n, items.length - 1) + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault(); // never sends the form of the service
      choose(items[at]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // closes the panel, not the window
      setOpen(false);
    }
  };
  const optionId = (i: number) => `${id}-o${i}`;
  const placeOf = new Map(items.map((item, i) => [item === "new" ? "new" : item.id, i]));

  return (
    <div ref={box} className="mt-3">
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : show())}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`flex w-full items-center gap-3 rounded-[0.8rem] border bg-white px-4 py-3 text-left text-[0.9375rem] transition-colors ${
          open ? "border-(--accent) shadow-[0_0_0_3px_#08757a1f]" : "border-[#06222b40] hover:border-(--accent)"
        }`}
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#d3e9e7] text-[#08656b]">
          <Icon name="plus" className="size-4" />
        </span>
        <span className="flex-1">
          <span className="block font-medium">{label}</span>
          <span className="block text-[0.8125rem] text-(--mute)">
            {boats.length ? `${boats.length} boat${boats.length === 1 ? "" : "s"} in other services, or a new one` : "Add a new boat"}
          </span>
        </span>
        <Icon name="chevron" className={`size-5 text-(--mute) transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="mt-2 overflow-hidden rounded-[0.9rem] border border-(--rule) bg-white shadow-[0_18px_40px_-20px_rgb(6_34_43/0.35)]">
          <div className="relative border-b border-(--rule) p-2">
            <Icon name="search" className="pointer-events-none absolute left-5 top-1/2 size-4 -translate-y-1/2 text-(--mute)" />
            <input
              ref={search}
              type="search"
              role="combobox"
              aria-expanded
              aria-controls={`${id}-list`}
              aria-activedescendant={optionId(at)}
              aria-label="Search boats"
              placeholder="Search by name, size or service…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={keys}
              className="h-10 w-full rounded-[0.6rem] bg-foam pl-9 pr-3 text-[0.9375rem] outline-none focus:bg-white focus:shadow-[0_0_0_2px_#08757a40]"
            />
          </div>
          <ul id={`${id}-list`} role="listbox" aria-label="Boats" className="max-h-80 overflow-y-auto py-1">
            {groups.map((g) => (
              <li key={g.service.slug} role="presentation">
                <p className="px-4 pb-1 pt-3 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-(--mute)">From {g.service.title}</p>
                <ul role="group" aria-label={g.service.title}>
                  {g.boats.map((b) => {
                    const i = placeOf.get(b.id)!;
                    return (
                      <li
                        key={b.id}
                        id={optionId(i)}
                        role="option"
                        aria-selected={i === at}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => choose(b)}
                        className={`mx-1 flex cursor-pointer items-center gap-3 rounded-[0.6rem] px-3 py-2 ${i === at ? "bg-[#e6f2f1]" : ""}`}
                      >
                        <span className="relative grid h-10 w-14 shrink-0 place-items-center overflow-hidden rounded-[0.45rem] bg-ink/8">
                          {b.photo ? <Image src={b.photo} alt="" fill sizes="3.5rem" className="object-cover" /> : <Icon name="boat" className="size-5 text-(--mute)" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[0.9375rem] font-medium">{b.name}</span>
                          <span className="block truncate text-[0.8125rem] text-(--mute)">{factsOf(b) || "No details yet"}</span>
                        </span>
                        <Badge tone={TONE[b.status]}>{BOAT_STATUS_LABEL[b.status]}</Badge>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
            {!groups.length && (
              <li role="presentation" className="px-4 py-5 text-center text-[0.875rem] text-(--mute)">
                {boats.length ? `No boat matches “${q.trim()}”.` : "No other boats yet."}
              </li>
            )}
            <li
              id={optionId(items.length - 1)}
              role="option"
              aria-selected={at === items.length - 1}
              onMouseEnter={() => setActive(items.length - 1)}
              onClick={() => choose("new")}
              className={`sticky bottom-0 mt-1 flex cursor-pointer items-center gap-3 border-t border-(--rule) bg-white px-4 py-3 text-[0.9375rem] font-medium text-(--accent) ${
                at === items.length - 1 ? "bg-[#e6f2f1]!" : ""
              }`}
            >
              <span className="grid size-8 place-items-center rounded-full border border-dashed border-(--accent)">
                <Icon name="plus" className="size-4" />
              </span>
              Add a new boat
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * The boats of the service in its form, with a dropdown to pick a boat of another service (it moves here) or add a new one.
 * A saved service (`slug`): changed at once. A new one: kept in `pending` and saved by the service form afterwards.
 */
export function BoatsField({
  slug,
  title,
  services,
  pending,
  setPending,
}: {
  slug: string | null;
  title: string;
  /** every service, to name where a boat comes from */
  services: Service[];
  pending: BoatRow[];
  setPending: (update: (all: BoatRow[]) => BoatRow[]) => void;
}) {
  const [boats, setBoats] = useState<BoatRow[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let gone = false;
    send<BoatRow[]>("GET", "/api/studio/boats").then((r) => {
      if (gone) return;
      if (r.ok) setBoats(r.data);
      else setError(r.error);
    });
    return () => {
      gone = true;
    };
  }, []);

  if (error) return <Note text={`The boats could not be loaded: ${error}`} bad />;
  if (!boats)
    return (
      <div aria-busy className="space-y-2">
        {[0, 1].map((i) => (
          <Shimmer key={i} className="h-16 w-full rounded-[0.8rem]" />
        ))}
      </div>
    );

  if (!slug) {
    // a new service: picked boats wait in `pending` (with their own id) and move once it is saved
    const picked = new Set(pending.map((p) => p.id));
    return (
      <BoatList
        service={{ slug: "", title }}
        boats={pending}
        setBoats={setPending}
        local
        choices={{
          boats: boats.filter((b) => !picked.has(b.id)),
          services,
          onPick: (b) => setPending((all) => [...all, { ...b, serviceSlug: "", sortOrder: all.length }]),
        }}
      />
    );
  }

  const put = (update: (all: BoatRow[]) => BoatRow[]) => setBoats((all) => update(all ?? []));
  const pick = async (boat: BoatRow) => {
    const from = services.find((sv) => sv.slug === boat.serviceSlug)?.title ?? (boat.serviceSlug ? "its service" : "no service");
    const sure = await confirmAction({
      title: `Move “${boat.name}” here?`,
      text: `A boat belongs to one service: it will be taken out of ${from} and listed under ${title || "this service"}.`,
      confirm: "Move it here",
    });
    if (!sure) return;
    const sortOrder = boats.filter((b) => b.serviceSlug === slug).length;
    const r = await send<BoatRow>("PATCH", `/api/studio/boats/${boat.id}`, { serviceSlug: slug, sortOrder });
    if (!r.ok) return toast.error("Not moved", r.error);
    put((all) => all.map((b) => (b.id === boat.id ? r.data : b)));
    toast.success(`“${boat.name}” moved here`, `From ${from}.`);
  };
  return (
    <BoatList
      service={{ slug, title }}
      boats={boats}
      setBoats={put}
      onMoved={() => {}} // moved to another service in its window: it simply leaves this list
      choices={{ boats: boats.filter((b) => b.serviceSlug !== slug), services, onPick: pick }}
    />
  );
}

/** After a new service is saved: its boats are added under it, in their order. Returns how many failed. */
export async function addPendingBoats(slug: string, pending: BoatRow[]) {
  let failed = 0;
  for (const [i, b] of [...pending].sort((x, y) => x.sortOrder - y.sortOrder).entries()) {
    const { name, description, photos, length, capacity, pricePerHour, status } = b; // not its local id
    const data = { name, description, photos, length, capacity, pricePerHour, status, serviceSlug: slug };
    // a boat picked from another service is moved here; a new one is added
    const r = isLocal(b.id) ? await send("POST", "/api/studio/boats", data) : await send("PATCH", `/api/studio/boats/${b.id}`, { ...data, sortOrder: i });
    if (!r.ok) failed++;
  }
  return failed;
}
