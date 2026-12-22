"use client";

import Image from "next/image";
import { useEffect, useId, useState } from "react";
import { Shimmer } from "@/components/Shimmer";
import { slugify, type CategoryRow } from "@/lib/categories";
import { askToClose, confirmAndRun, toast } from "@/lib/notify";
import { send } from "@/lib/studio/client";
import { ImageField } from "./ImagePicker";
import { CARD_GRID, ItemCard, usePages } from "./ItemCard";
import Pager from "./Pager";
import { CARD, GOLD, Icon, ICON_BTN, INPUT, LABEL, LINE, Modal, NAVY, Note } from "./ui";

// Services as the website shows them (table Category): made on the Services page of the admin panel, picked by each yacht.
// - CategoryManager: the page that lists them, to add, change, order and delete them
// - CategoryPicker: the dropdown in the form of a yacht
// - CategoryForm: the window to add or change one

type Draft = { id?: string; title: string; slug: string; photo: string; price: string; about: string };
type Errors = Record<string, string>;

const hint = (error: string | undefined, text: string) => (
  <span className={`mt-1.5 block text-[0.8125rem] ${error ? "text-[#a52a2a]" : "text-(--mute)"}`}>{error ?? text}</span>
);

// ── the window to add or change one ─────────────────────────────────────────

export function CategoryForm({ initial, onSaved, onClose }: { initial?: CategoryRow; onSaved: (row: CategoryRow) => void; onClose: () => void }) {
  const start: Draft = initial
    ? { id: initial.id, title: initial.title, slug: initial.slug, photo: initial.photo, price: initial.price, about: initial.about }
    : { title: "", slug: "", photo: "", price: "", about: "" };
  const [draft, setDraft] = useState(start);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(start);

  const close = async () => {
    if (busy) return;
    if (!(await askToClose(changed, "This service will not be saved."))) return;
    onClose();
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // it may sit inside the form of a yacht
    const { id, ...data } = draft;
    // a new one gets its address from its name; an existing one keeps its own, so old links still work
    const sent = id ? data : { ...data, slug: slugify(data.title) };
    setBusy(true);
    const r = await send<CategoryRow>(id ? "PATCH" : "POST", `/api/studio/categories${id ? `/${id}` : ""}`, sent);
    setBusy(false);
    if (!r.ok) {
      setErrors(r.fields ?? {});
      return toast.error("Not saved", r.error);
    }
    toast.success(id ? `“${r.data.title}” updated` : `“${r.data.title}” added`, "It is on the website now.");
    onSaved(r.data);
  };

  return (
    <Modal title={draft.id ? "Edit service" : "Add a service"} onClose={close} wide>
      <form onSubmit={save} className="space-y-6" noValidate>
        <label className="block">
          <span className={`${LABEL} mb-1.5 block`}>Name</span>
          <input
            value={draft.title}
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            maxLength={60}
            placeholder="Like Fishing trip"
            aria-invalid={!!errors.title}
            className={INPUT}
            autoFocus
          />
          {hint(errors.title ?? (draft.id ? undefined : errors.slug), draft.id ? `Its page: /services/${draft.slug}` : "Its page gets its address from the name.")}
        </label>
        <div>
          <span className={`${LABEL} mb-1.5 block`}>Image</span>
          <ImageField value={draft.photo} onChange={(photo) => setDraft((d) => ({ ...d, photo }))} invalid={!!errors.photo} />
          {hint(errors.photo, "On the home page and at the top of its page.")}
        </div>
        <label className="block">
          <span className={`${LABEL} mb-1.5 block`}>Price (AED)</span>
          <input
            value={draft.price}
            onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value.replace(/[^0-9]/g, "") }))}
            inputMode="numeric"
            maxLength={8}
            placeholder="Like 500"
            aria-invalid={!!errors.price}
            className={INPUT}
          />
          {hint(errors.price, "What it adds to a trip when a guest picks it while booking. Empty: free with the trip.")}
        </label>
        <label className="block">
          <span className={`${LABEL} mb-1.5 block`}>About</span>
          <textarea
            value={draft.about}
            onChange={(e) => setDraft((d) => ({ ...d, about: e.target.value }))}
            maxLength={3000}
            rows={7}
            placeholder="What this service is. Each new line is a new paragraph."
            aria-invalid={!!errors.about}
            className={`${INPUT} h-auto py-3 leading-relaxed`}
          />
          {hint(errors.about, "Shown on its page. Visitors cannot book from it.")}
        </label>
        <div className="flex flex-wrap justify-end gap-3 border-t border-(--rule) pt-5">
          <button type="button" className={LINE} onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={NAVY} disabled={busy || !changed}>
            {busy ? "Saving…" : draft.id ? "Save changes" : "Add service"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ── loading the list ────────────────────────────────────────────────────────

function useCategoryList(initial?: CategoryRow[]) {
  const [rows, setRows] = useState<CategoryRow[] | null>(initial ?? null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (initial) return;
    let gone = false;
    send<CategoryRow[]>("GET", "/api/studio/categories").then((r) => {
      if (gone) return;
      if (r.ok) setRows(r.data);
      else setError(r.error);
    });
    return () => {
      gone = true;
    };
  }, [initial]);
  const put = (row: CategoryRow) => setRows((all) => (all?.some((c) => c.id === row.id) ? all.map((c) => (c.id === row.id ? row : c)) : [...(all ?? []), row]));
  return { rows, setRows, error, put };
}

// ── the dropdown in the form of a yacht ─────────────────────────────────────

export function CategoryPicker({ value, onChange, label }: { value: string; onChange: (id: string) => void; label: string }) {
  const id = useId();
  const { rows, error } = useCategoryList();

  if (error) return <Note text={`The services could not be loaded: ${error}`} bad />;
  if (!rows) return <Shimmer className="h-11 w-full rounded-[0.8rem]" />;

  // one deleted since: shown as none, and saved as none
  const picked = rows.some((c) => c.id === value) ? value : "";
  return (
    <select id={id} aria-label={label} value={picked} onChange={(e) => onChange(e.target.value)} className={INPUT}>
      <option value="">No service</option>
      {rows.map((c) => (
        <option key={c.id} value={c.id}>
          {c.title}
        </option>
      ))}
    </select>
  );
}

// ── ticks in the form of a yacht: the services a package includes ───────────

export function CategoryChecks({ value, onChange, label }: { value: string[]; onChange: (ids: string[]) => void; label: string }) {
  const { rows, error } = useCategoryList();

  if (error) return <Note text={`The services could not be loaded: ${error}`} bad />;
  if (!rows) return <Shimmer className="h-11 w-full rounded-[0.8rem]" />;
  if (!rows.length) return <Note text="No services yet. Add them on the Services page, then tick them here." />;

  const picked = new Set(value);
  const flip = (id: string) => onChange(rows.filter((c) => (c.id === id ? !picked.has(id) : picked.has(c.id))).map((c) => c.id));
  return (
    <fieldset aria-label={label} className="flex flex-wrap gap-2">
      {rows.map((c) => (
        <label
          key={c.id}
          // relative: the hidden box is placed in the chip, so ticking it never scrolls the window it is in
          className="relative inline-flex cursor-pointer items-center gap-2 rounded-full border border-(--rule) bg-white px-3.5 py-1.5 text-[0.875rem] transition-colors has-checked:border-navy-deep has-checked:bg-navy-deep has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--accent)"
        >
          <input type="checkbox" checked={picked.has(c.id)} onChange={() => flip(c.id)} className="sr-only" />
          {picked.has(c.id) && <Icon name="check" className="size-3.5" />}
          {c.title}
        </label>
      ))}
    </fieldset>
  );
}

// ── the Services page ───────────────────────────────────────────────────────

export default function CategoryManager({ initial }: { initial: CategoryRow[] }) {
  const { rows, setRows, put } = useCategoryList(initial);
  const [editing, setEditing] = useState<CategoryRow | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const list = rows ?? [];
  const paged = usePages(list, 12);

  const move = async (i: number, to: number) => {
    const next = [...list];
    next.splice(to, 0, ...next.splice(i, 1));
    const ordered = next.map((c, n) => ({ ...c, sortOrder: n }));
    const changed = ordered.filter((c) => list.find((b) => b.id === c.id)!.sortOrder !== c.sortOrder);
    setRows(ordered);
    setBusy(true);
    const results = await Promise.all(changed.map((c) => send("PATCH", `/api/studio/categories/${c.id}`, { sortOrder: c.sortOrder })));
    setBusy(false);
    const failed = results.find((r) => !r.ok);
    if (failed && !failed.ok) toast.error("Order not saved", failed.error);
    else toast.success("Order saved");
  };

  const remove = async (c: CategoryRow) => {
    const done = await confirmAndRun({
      title: "Delete this service?",
      text: `“${c.title}” and its page will be removed from the website. The yachts under it stay, under no service. This cannot be undone.`,
      confirm: "Yes, delete",
      danger: true,
      run: () => send("DELETE", `/api/studio/categories/${c.id}`),
    });
    if (!done) return;
    setRows(list.filter((x) => x.id !== c.id));
    toast.success(`“${c.title}” deleted`);
  };

  return (
    <>
      <div className="mb-5 flex justify-end">
        <button type="button" className={`${GOLD} max-sm:w-full`} onClick={() => setEditing("new")}>
          <Icon name="plus" className="size-4" /> Add service
        </button>
      </div>
      {list.length ? (
        <>
          <ul className={CARD_GRID}>
            {paged.rows.map((c, n) => {
              const i = paged.from + n; // its place in the whole list
              return (
                <ItemCard
                  key={c.id}
                  title={c.title}
                  onOpen={() => setEditing(c)}
                  number={i + 1}
                  cover={c.photo ? <Image src={c.photo} alt="" fill sizes="16rem" className="object-cover" /> : <Icon name="image" className="absolute inset-0 m-auto size-10 text-(--mute)" />}
                  actions={
                    <>
                      <button type="button" className={ICON_BTN} aria-label={`Move ${c.title} earlier`} title="Move earlier" disabled={busy || i === 0} onClick={() => move(i, i - 1)}>
                        <Icon name="arrow" className="size-4 rotate-180" />
                      </button>
                      <button type="button" className={ICON_BTN} aria-label={`Move ${c.title} later`} title="Move later" disabled={busy || i === list.length - 1} onClick={() => move(i, i + 1)}>
                        <Icon name="arrow" className="size-4" />
                      </button>
                      <a href={`/services/${c.slug}`} target="_blank" rel="noopener noreferrer" className={`${ICON_BTN} ml-auto`} aria-label={`Open the page of ${c.title}`} title="Open its page">
                        <Icon name="link" className="size-4" />
                      </a>
                      <button type="button" className={ICON_BTN} aria-label={`Edit ${c.title}`} title="Edit" onClick={() => setEditing(c)}>
                        <Icon name="pen" className="size-4" />
                      </button>
                      <button
                        type="button"
                        className={`${ICON_BTN} hover:bg-[#a52a2a]/10! hover:text-[#a52a2a]!`}
                        aria-label={`Delete ${c.title}`}
                        title="Delete"
                        onClick={() => remove(c)}
                      >
                        <Icon name="trash" className="size-4" />
                      </button>
                    </>
                  }
                >
                  <p className="mt-1 line-clamp-2 text-[0.8125rem] leading-snug text-(--mute)">{c.about || "No about text yet"}</p>
                </ItemCard>
              );
            })}
          </ul>
          <Pager
            page={paged.page}
            pages={paged.pages}
            onPage={paged.setPage}
            label="Pages of services"
            summary={`${paged.from + 1}–${paged.from + paged.rows.length} of ${list.length} services`}
          />
        </>
      ) : (
        <div className={`${CARD} p-8 text-center`}>
          <p className="text-(--mute)">No services yet. Add the first one, then pick it in the form of each yacht.</p>
          <button type="button" className={`${LINE} mt-4`} onClick={() => setEditing("new")}>
            <Icon name="plus" className="size-4" /> Add service
          </button>
        </div>
      )}
      {editing && (
        <CategoryForm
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
