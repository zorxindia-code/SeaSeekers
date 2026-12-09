"use client";

import { useEffect, useId, useState } from "react";
import { Shimmer } from "@/components/Shimmer";
import type { CaptainRow } from "@/lib/captains";
import { askToClose, confirmAndRun, toast } from "@/lib/notify";
import { send } from "@/lib/studio/client";
import { CARD_GRID, ItemCard, usePages } from "./ItemCard";
import Pager from "./Pager";
import { CARD, GOLD, Icon, ICON_BTN, INPUT, LABEL, LINE, Modal, NAVY, Note } from "./ui";

// Captains are made once (Captains page of the admin panel) and picked by each service:
// - CaptainManager: the page that lists them, to add, change, order and delete them
// - CaptainPicker: the dropdown in the form of a service (captains are added on the Captains page only)
// - CaptainForm: the window to add or change one

type Draft = { id?: string; name: string; phone: string };
type Errors = Record<string, string>;

// ── the window to add or change one ─────────────────────────────────────────

export function CaptainForm({ initial, onSaved, onClose }: { initial?: CaptainRow; onSaved: (row: CaptainRow) => void; onClose: () => void }) {
  const start: Draft = initial ? { id: initial.id, name: initial.name, phone: initial.phone } : { name: "", phone: "" };
  const [draft, setDraft] = useState(start);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(start);

  const close = async () => {
    if (busy) return;
    if (!(await askToClose(changed, "This captain will not be saved."))) return;
    onClose();
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // it may sit inside the form of a service
    const { id, ...data } = draft;
    setBusy(true);
    const r = await send<CaptainRow>(id ? "PATCH" : "POST", `/api/studio/captains${id ? `/${id}` : ""}`, data);
    setBusy(false);
    if (!r.ok) {
      setErrors(r.fields ?? {});
      return toast.error("Not saved", r.error);
    }
    toast.success(id ? `“${r.data.name}” updated` : `“${r.data.name}” added`);
    onSaved(r.data);
  };

  return (
    <Modal title={draft.id ? "Edit captain" : "Add a captain"} onClose={close}>
      <form onSubmit={save} className="space-y-6" noValidate>
        <label className="block">
          <span className={`${LABEL} mb-1.5 block`}>Name</span>
          <input
            value={draft.name}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            maxLength={80}
            placeholder="Enter your name"
            aria-invalid={!!errors.name}
            className={INPUT}
            autoFocus
          />
          <span className={`mt-1.5 block text-[0.8125rem] ${errors.name ? "text-[#a52a2a]" : "text-(--mute)"}`}>{errors.name ?? "Shown on the page of each service they are on"}</span>
        </label>
        <label className="block">
          <span className={`${LABEL} mb-1.5 block`}>Phone (optional)</span>
          <input
            type="tel"
            value={draft.phone}
            onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))}
            maxLength={30}
            placeholder="Enter your phone number"
            aria-invalid={!!errors.phone}
            className={INPUT}
          />
          <span className={`mt-1.5 block text-[0.8125rem] ${errors.phone ? "text-[#a52a2a]" : "text-(--mute)"}`}>{errors.phone ?? "For the team only: never shown on the website"}</span>
        </label>
        <div className="flex flex-wrap justify-end gap-3 border-t border-(--rule) pt-5">
          <button type="button" className={LINE} onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={NAVY} disabled={busy || !changed}>
            {busy ? "Saving…" : draft.id ? "Save changes" : "Add captain"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ── loading the list ────────────────────────────────────────────────────────

function useCaptainList(initial?: CaptainRow[]) {
  const [rows, setRows] = useState<CaptainRow[] | null>(initial ?? null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (initial) return;
    let gone = false;
    send<CaptainRow[]>("GET", "/api/studio/captains").then((r) => {
      if (gone) return;
      if (r.ok) setRows(r.data);
      else setError(r.error);
    });
    return () => {
      gone = true;
    };
  }, [initial]);
  const put = (row: CaptainRow) => setRows((all) => (all?.some((c) => c.id === row.id) ? all.map((c) => (c.id === row.id ? row : c)) : [...(all ?? []), row]));
  return { rows, setRows, error, put };
}

// ── the dropdown in the form of a service ───────────────────────────────────

export function CaptainPicker({ value, onChange, label }: { value: string; onChange: (id: string) => void; label: string }) {
  const id = useId();
  const { rows, error } = useCaptainList();

  if (error) return <Note text={`The captains could not be loaded: ${error}`} bad />;
  if (!rows) return <Shimmer className="h-11 w-full rounded-[0.8rem]" />;

  // one deleted since: shown as none, and saved as none
  const picked = rows.some((c) => c.id === value) ? value : "";
  return (
    <select id={id} aria-label={label} value={picked} onChange={(e) => onChange(e.target.value)} className={INPUT}>
      <option value="">No captain</option>
      {rows.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

// ── the Captains page ───────────────────────────────────────────────────────

export default function CaptainManager({ initial }: { initial: CaptainRow[] }) {
  const { rows, setRows, put } = useCaptainList(initial);
  const [editing, setEditing] = useState<CaptainRow | "new" | null>(null);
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
    const results = await Promise.all(changed.map((c) => send("PATCH", `/api/studio/captains/${c.id}`, { sortOrder: c.sortOrder })));
    setBusy(false);
    const failed = results.find((r) => !r.ok);
    if (failed && !failed.ok) toast.error("Order not saved", failed.error);
    else toast.success("Order saved");
  };

  const remove = async (c: CaptainRow) => {
    const done = await confirmAndRun({
      title: "Delete this captain?",
      text: `“${c.name}” will be removed from every service that picked them; those services will have no captain. This cannot be undone.`,
      confirm: "Yes, delete",
      danger: true,
      run: () => send("DELETE", `/api/studio/captains/${c.id}`),
    });
    if (!done) return;
    setRows(list.filter((x) => x.id !== c.id));
    toast.success(`“${c.name}” deleted`);
  };

  return (
    <>
      <div className="mb-5 flex justify-end">
        <button type="button" className={`${GOLD} max-sm:w-full`} onClick={() => setEditing("new")}>
          <Icon name="plus" className="size-4" /> Add captain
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
                  title={c.name}
                  onOpen={() => setEditing(c)}
                  number={i + 1}
                  coverClass="aspect-[16/7] bg-[#0c1a2a] text-white"
                  cover={<Icon name="users" className="absolute inset-0 m-auto size-12" />}
                  actions={
                    <>
                      <button type="button" className={ICON_BTN} aria-label={`Move ${c.name} earlier`} title="Move earlier" disabled={busy || i === 0} onClick={() => move(i, i - 1)}>
                        <Icon name="arrow" className="size-4 rotate-180" />
                      </button>
                      <button type="button" className={ICON_BTN} aria-label={`Move ${c.name} later`} title="Move later" disabled={busy || i === list.length - 1} onClick={() => move(i, i + 1)}>
                        <Icon name="arrow" className="size-4" />
                      </button>
                      <button type="button" className={`${ICON_BTN} ml-auto`} aria-label={`Edit ${c.name}`} title="Edit" onClick={() => setEditing(c)}>
                        <Icon name="pen" className="size-4" />
                      </button>
                      <button
                        type="button"
                        className={`${ICON_BTN} hover:bg-[#a52a2a]/10! hover:text-[#a52a2a]!`}
                        aria-label={`Delete ${c.name}`}
                        title="Delete"
                        onClick={() => remove(c)}
                      >
                        <Icon name="trash" className="size-4" />
                      </button>
                    </>
                  }
                >
                  <p className="mt-1 text-[0.8125rem] leading-snug text-(--mute)">{c.phone || "No phone"}</p>
                </ItemCard>
              );
            })}
          </ul>
          <Pager
            page={paged.page}
            pages={paged.pages}
            onPage={paged.setPage}
            label="Pages of captains"
            summary={`${paged.from + 1}–${paged.from + paged.rows.length} of ${list.length} captains`}
          />
        </>
      ) : (
        <div className={`${CARD} p-8 text-center`}>
          <p className="text-(--mute)">No captains yet. Add the first one, then pick them in a service.</p>
          <button type="button" className={`${LINE} mt-4`} onClick={() => setEditing("new")}>
            <Icon name="plus" className="size-4" /> Add captain
          </button>
        </div>
      )}
      {editing && (
        <CaptainForm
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
