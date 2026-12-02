"use client";

import { useEffect, useState } from "react";
import { Shimmer } from "@/components/Shimmer";
import { AMENITY_ICONS, AmenitySvg, type AmenityRow } from "@/lib/amenities";
import { askToClose, confirmAndRun, toast } from "@/lib/notify";
import { send } from "@/lib/studio/client";
import { CARD_GRID, ItemCard, usePages } from "./ItemCard";
import Pager from "./Pager";
import { CARD, GOLD, Icon, ICON_BTN, INPUT, LABEL, LINE, Modal, NAVY, Note } from "./ui";

// Amenities (Luxury bathroom, Speaker…) are made once and picked by each service:
// - AmenityManager: the page that lists them, to add, change, order and delete them
// - AmenityPicker: tiles to pick from in the form of a service, which can also make a new one
// - AmenityForm: the window both use to add or change one

type Draft = { id?: string; icon: string; title: string; text: string };
type Errors = Record<string, string>;

/** Every icon, the tick ("") first */
const ICONS: [string, string][] = [["", "Tick"], ...Object.entries(AMENITY_ICONS).map(([k, v]): [string, string] => [k, v.label])];

// ── the window to add or change one ─────────────────────────────────────────

export function AmenityForm({ initial, onSaved, onClose }: { initial?: AmenityRow; onSaved: (row: AmenityRow) => void; onClose: () => void }) {
  const start: Draft = initial ? { id: initial.id, icon: initial.icon, title: initial.title, text: initial.text } : { icon: "", title: "", text: "" };
  const [draft, setDraft] = useState(start);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(start);

  const close = async () => {
    if (busy) return;
    if (!(await askToClose(changed, "This amenity will not be saved."))) return;
    onClose();
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // it may sit inside the form of a service
    const { id, ...data } = draft;
    setBusy(true);
    const r = await send<AmenityRow>(id ? "PATCH" : "POST", `/api/studio/amenities${id ? `/${id}` : ""}`, data);
    setBusy(false);
    if (!r.ok) {
      setErrors(r.fields ?? {});
      return toast.error("Not saved", r.error);
    }
    toast.success(id ? `“${r.data.title}” updated` : `“${r.data.title}” added`);
    onSaved(r.data);
  };

  return (
    <Modal title={draft.id ? "Edit amenity" : "Add an amenity"} onClose={close} wide>
      <form onSubmit={save} className="space-y-6" noValidate>
        <fieldset>
          <legend className={`${LABEL} mb-2`}>Icon</legend>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {ICONS.map(([key, label]) => {
              const on = draft.icon === key;
              return (
                <button
                  key={key || "tick"}
                  type="button"
                  aria-pressed={on}
                  title={label}
                  onClick={() => setDraft((d) => ({ ...d, icon: key }))}
                  className={`flex flex-col items-center gap-1.5 rounded-[0.8rem] border p-2.5 text-[0.6875rem] leading-tight transition-colors ${
                    on ? "border-(--accent) bg-(--accent) text-white" : "border-(--rule) bg-white text-(--mute) hover:border-(--accent) hover:text-ink"
                  }`}
                >
                  <AmenitySvg icon={key} className="size-8" />
                  <span className="line-clamp-2 text-center">{label}</span>
                </button>
              );
            })}
          </div>
          {errors.icon && <p className="mt-1.5 text-[0.8125rem] text-[#a52a2a]">{errors.icon}</p>}
        </fieldset>
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block">
            <span className={`${LABEL} mb-1.5 block`}>Name</span>
            <input value={draft.title} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))} maxLength={40} placeholder="Luxury bathroom" aria-invalid={!!errors.title} className={INPUT} autoFocus />
            <span className={`mt-1.5 block text-[0.8125rem] ${errors.title ? "text-[#a52a2a]" : "text-(--mute)"}`}>{errors.title ?? "Up to 40 characters"}</span>
          </label>
          <label className="block">
            <span className={`${LABEL} mb-1.5 block`}>Text (optional)</span>
            <input value={draft.text} onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))} maxLength={120} placeholder="Enjoy lavish sea-view bathrooms." aria-invalid={!!errors.text} className={INPUT} />
            <span className={`mt-1.5 block text-[0.8125rem] ${errors.text ? "text-[#a52a2a]" : "text-(--mute)"}`}>{errors.text ?? "One short line"}</span>
          </label>
        </div>
        {/* how the card looks on the website */}
        <div className="rounded-[0.9rem] bg-[#0c1a2a] p-5">
          <p className={`${LABEL} mb-3 text-white/60!`}>On the website</p>
          <div className="max-w-xs rounded-[0.9rem] border border-white/12 bg-white/[0.08] p-5 text-white">
            <AmenitySvg icon={draft.icon} className="size-12" />
            <p className="mt-4 font-serif text-[0.95rem] font-semibold">01.</p>
            <p className="font-serif text-[1.25rem] font-bold uppercase italic leading-tight text-[#dcbc7e]">{draft.title || "Name"}</p>
            {draft.text && <p className="mt-2 text-[0.875rem] text-white/85">{draft.text}</p>}
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-3 border-t border-(--rule) pt-5">
          <button type="button" className={LINE} onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={NAVY} disabled={busy || !changed}>
            {busy ? "Saving…" : draft.id ? "Save changes" : "Add amenity"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ── loading the list ────────────────────────────────────────────────────────

function useAmenityList(initial?: AmenityRow[]) {
  const [rows, setRows] = useState<AmenityRow[] | null>(initial ?? null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (initial) return;
    let gone = false;
    send<AmenityRow[]>("GET", "/api/studio/amenities").then((r) => {
      if (gone) return;
      if (r.ok) setRows(r.data);
      else setError(r.error);
    });
    return () => {
      gone = true;
    };
  }, [initial]);
  const put = (row: AmenityRow) => setRows((all) => (all?.some((a) => a.id === row.id) ? all.map((a) => (a.id === row.id ? row : a)) : [...(all ?? []), row]));
  return { rows, setRows, error, put };
}

// ── the picker in the form of a service: the chosen ones in order, then tiles of the others ──

export function AmenityPicker({ value, onChange, max }: { value: string[]; onChange: (ids: string[]) => void; max: number }) {
  const { rows, error, put } = useAmenityList();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AmenityRow | null>(null);
  const [find, setFind] = useState("");

  if (error) return <Note text={`The amenities could not be loaded: ${error}`} bad />;
  if (!rows)
    return (
      <div aria-busy className="flex flex-wrap gap-2">
        {[0, 1, 2].map((i) => (
          <Shimmer key={i} className="h-9 w-36 rounded-full" />
        ))}
      </div>
    );

  const byId = new Map(rows.map((a) => [a.id, a]));
  const chosen = value.filter((id) => byId.has(id)); // deleted ones are dropped on the next save
  const left = rows.filter((a) => !chosen.includes(a.id));
  const needle = find.trim().toLowerCase();
  const shownLeft = needle ? left.filter((a) => `${a.title} ${a.text}`.toLowerCase().includes(needle)) : left;
  const full = chosen.length >= max;
  const move = (i: number, to: number) => {
    const next = [...chosen];
    next.splice(to, 0, ...next.splice(i, 1));
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {chosen.length > 0 && (
        <ul className="divide-y divide-(--rule) overflow-hidden rounded-[0.9rem] border border-(--rule)">
          {chosen.map((id, i) => {
            const a = byId.get(id)!;
            return (
              <li key={id} className="flex items-center gap-3 bg-white px-3 py-2">
                <span className="grid size-9 shrink-0 place-items-center rounded-[0.6rem] bg-[#0c1a2a] text-white">
                  <AmenitySvg icon={a.icon} className="size-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-medium">{a.title}</span>
                  {a.text && <span className="block truncate text-[0.8125rem] text-(--mute)">{a.text}</span>}
                </span>
                <button type="button" className={ICON_BTN} aria-label={`Move ${a.title} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                  <Icon name="up" className="size-4" />
                </button>
                <button type="button" className={ICON_BTN} aria-label={`Move ${a.title} down`} disabled={i === chosen.length - 1} onClick={() => move(i, i + 1)}>
                  <Icon name="down" className="size-4" />
                </button>
                <button type="button" className={ICON_BTN} aria-label={`Edit ${a.title}`} title="Edit (for every service)" onClick={() => setEditing(a)}>
                  <Icon name="pen" className="size-4" />
                </button>
                <button type="button" className={ICON_BTN} aria-label={`Remove ${a.title}`} title="Remove from this service" onClick={() => onChange(chosen.filter((x) => x !== id))}>
                  <Icon name="close" className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {/* the amenities not chosen yet, as tiles with their icon: a click adds one; a search when there are many */}
      <div className="rounded-[0.9rem] border border-(--rule) bg-foam/40 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-[0.8125rem] font-medium text-(--mute)">
            {full ? `All ${max} places taken: remove one to add another.` : left.length ? `Click to add · ${left.length} more to choose from` : "Every amenity is added."}
          </p>
          {left.length > 8 && (
            <div className="relative">
              <Icon name="search" className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-(--mute)" />
              <input
                type="search"
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder="Find an amenity"
                aria-label="Find an amenity"
                className={`${INPUT} w-44! py-1.5! pl-8! text-[0.8125rem]!`}
              />
            </div>
          )}
          {left.length > 0 && !full && (
            <button type="button" className={`${LINE} py-1.5! text-[0.8125rem]!`} onClick={() => onChange([...chosen, ...left.map((a) => a.id)].slice(0, max))}>
              <Icon name="plus" className="size-3.5" /> {chosen.length ? "Add the rest" : "Add all"} ({Math.min(left.length, max - chosen.length)})
            </button>
          )}
          {chosen.length > 1 && (
            <button type="button" className={`${LINE} py-1.5! text-[0.8125rem]!`} onClick={() => onChange([])}>
              Remove all
            </button>
          )}
        </div>
        <ul className="mt-3 grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr))]">
          {shownLeft.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                disabled={full}
                onClick={() => onChange([...chosen, a.id])}
                title={a.text || a.title}
                className="group flex w-full items-center gap-2.5 rounded-[0.7rem] border border-(--rule) bg-white p-2 text-left transition-[border-color,box-shadow] hover:border-(--accent) hover:shadow-[0_6px_18px_-12px_rgb(23_32_42/0.5)] focus-visible:outline-2 focus-visible:outline-(--accent) disabled:pointer-events-none disabled:opacity-45"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-[0.5rem] bg-[#0c1a2a] text-white">
                  <AmenitySvg icon={a.icon} className="size-5" />
                </span>
                <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-medium">{a.title}</span>
                <Icon name="plus" className="size-3.5 shrink-0 text-(--mute) transition-colors group-hover:text-(--accent)" />
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => setCreating(true)}
              disabled={full}
              className="flex h-full min-h-12 w-full items-center justify-center gap-1.5 rounded-[0.7rem] border border-dashed border-(--accent)/50 p-2 text-[0.8125rem] font-medium text-(--accent) transition-colors hover:bg-(--accent)/6 disabled:opacity-45"
            >
              <Icon name="plus" className="size-3.5" /> New amenity
            </button>
          </li>
        </ul>
        {find && !shownLeft.length && <p className="mt-2 text-[0.8125rem] text-(--mute)">No amenity is called “{find}”. Make it with “New amenity”.</p>}
      </div>
      {editing && (
        <AmenityForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={(row) => {
            put(row); // the same amenity in every service: live at once
            setEditing(null);
          }}
        />
      )}
      {creating && (
        <AmenityForm
          onClose={() => setCreating(false)}
          onSaved={(row) => {
            put(row);
            onChange([...chosen, row.id]); // made from here: chosen at once
            setCreating(false);
          }}
        />
      )}
    </div>
  );
}

// ── the Amenities page ──────────────────────────────────────────────────────

export default function AmenityManager({ initial }: { initial: AmenityRow[] }) {
  const { rows, setRows, put } = useAmenityList(initial);
  const [editing, setEditing] = useState<AmenityRow | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const list = rows ?? [];
  const paged = usePages(list, 12);

  const move = async (i: number, to: number) => {
    const next = [...list];
    next.splice(to, 0, ...next.splice(i, 1));
    const ordered = next.map((a, n) => ({ ...a, sortOrder: n }));
    const changed = ordered.filter((a) => list.find((b) => b.id === a.id)!.sortOrder !== a.sortOrder);
    setRows(ordered);
    setBusy(true);
    const results = await Promise.all(changed.map((a) => send("PATCH", `/api/studio/amenities/${a.id}`, { sortOrder: a.sortOrder })));
    setBusy(false);
    const failed = results.find((r) => !r.ok);
    if (failed && !failed.ok) toast.error("Order not saved", failed.error);
    else toast.success("Order saved");
  };

  const remove = async (a: AmenityRow) => {
    const done = await confirmAndRun({
      title: "Delete this amenity?",
      text: `“${a.title}” will be removed from every service that shows it. This cannot be undone.`,
      confirm: "Yes, delete it",
      danger: true,
      run: () => send("DELETE", `/api/studio/amenities/${a.id}`),
    });
    if (!done) return;
    setRows(list.filter((x) => x.id !== a.id));
    toast.success(`“${a.title}” deleted`);
  };

  return (
    <>
      <div className="mb-5 flex justify-end">
        <button type="button" className={`${GOLD} max-sm:w-full`} onClick={() => setEditing("new")}>
          <Icon name="plus" className="size-4" /> Add amenity
        </button>
      </div>
      {list.length ? (
        <>
          <ul className={CARD_GRID}>
            {paged.rows.map((a, n) => {
              const i = paged.from + n; // its place in the whole list
              return (
                <ItemCard
                  key={a.id}
                  title={a.title}
                  onOpen={() => setEditing(a)}
                  number={i + 1}
                  coverClass="aspect-[16/7] bg-[#0c1a2a] text-white"
                  cover={<AmenitySvg icon={a.icon} className="absolute inset-0 m-auto size-14" />}
                  actions={
                    <>
                      <button type="button" className={ICON_BTN} aria-label={`Move ${a.title} earlier`} title="Move earlier" disabled={busy || i === 0} onClick={() => move(i, i - 1)}>
                        <Icon name="arrow" className="size-4 rotate-180" />
                      </button>
                      <button
                        type="button"
                        className={ICON_BTN}
                        aria-label={`Move ${a.title} later`}
                        title="Move later"
                        disabled={busy || i === list.length - 1}
                        onClick={() => move(i, i + 1)}
                      >
                        <Icon name="arrow" className="size-4" />
                      </button>
                      <button type="button" className={`${ICON_BTN} ml-auto`} aria-label={`Edit ${a.title}`} title="Edit" onClick={() => setEditing(a)}>
                        <Icon name="pen" className="size-4" />
                      </button>
                      <button
                        type="button"
                        className={`${ICON_BTN} hover:bg-[#a52a2a]/10! hover:text-[#a52a2a]!`}
                        aria-label={`Delete ${a.title}`}
                        title="Delete"
                        onClick={() => remove(a)}
                      >
                        <Icon name="trash" className="size-4" />
                      </button>
                    </>
                  }
                >
                  <p className="mt-1 line-clamp-2 text-[0.8125rem] leading-snug text-(--mute)">{a.text || "No text"}</p>
                </ItemCard>
              );
            })}
          </ul>
          <Pager
            page={paged.page}
            pages={paged.pages}
            onPage={paged.setPage}
            label="Pages of amenities"
            summary={`${paged.from + 1}–${paged.from + paged.rows.length} of ${list.length} amenities`}
          />
        </>
      ) : (
        <div className={`${CARD} p-8 text-center`}>
          <p className="text-(--mute)">No amenities yet. Add the first one, then pick it in a service.</p>
          <button type="button" className={`${LINE} mt-4`} onClick={() => setEditing("new")}>
            <Icon name="plus" className="size-4" /> Add amenity
          </button>
        </div>
      )}
      {editing && (
        <AmenityForm
          initial={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(row) => {
            put(row);
            setEditing(null);
          }}
        />
      )}
    </>
  );
}
