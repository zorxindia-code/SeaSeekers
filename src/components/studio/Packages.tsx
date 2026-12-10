"use client";

import { useState } from "react";
import { HOURS, hoursLabel } from "@/lib/booking";
import { confirmAction } from "@/lib/notify";
import { CategoryChecks } from "./Categories";
import { Icon, ICON_BTN, INPUT, LABEL, LINE } from "./ui";

// The hour packages of a yacht, in its form: each package is a card headed by how long it is (chosen there), with the
// services it includes ticked under it. A length is used once.

type Pack = { hours: string; services: string[] };
type Errors = Record<string, string>;

const err = (errors: Errors, key: string) =>
  errors[key] ? <span className="mt-1 block text-[0.8125rem] text-[#a52a2a]">{errors[key]}</span> : null;

export default function Packages({ value, onChange, errors: saved, path }: { value: Pack[]; onChange: (v: Pack[]) => void; errors: Errors; path: string }) {
  // a problem the last save found goes away once that field is changed (it is checked again at the next save)
  const [changed, setChanged] = useState<{ from: Errors; keys: Set<string> }>({ from: saved, keys: new Set() });
  const edited = changed.from === saved ? changed.keys : new Set<string>();
  const errors = Object.fromEntries(Object.entries(saved).filter(([k]) => !edited.has(k)));
  const used = new Set(value.map((p) => p.hours));
  const free = HOURS.map(String).filter((h) => !used.has(h));
  const set = (i: number, patch: Partial<Pack>) => {
    setChanged({ from: saved, keys: new Set([...edited, ...Object.keys(patch).map((k) => `${path}.${i}.${k}`)]) });
    onChange(value.map((p, n) => (n === i ? { ...p, ...patch } : p)));
  };
  // a new one takes the shortest length not used yet
  const add = () => free.length && onChange([...value, { hours: free[0], services: [] }]);
  const remove = async (i: number) => {
    const ok = await confirmAction({
      title: `Delete the ${hoursLabel(Number(value[i].hours)).toLowerCase()} package?`,
      text: "It is gone once you save.",
      confirm: "Yes, delete it",
      danger: true,
    });
    if (ok) onChange(value.filter((_, n) => n !== i));
  };

  return (
    <div className="space-y-3">
      {value.map((p, i) => {
        const at = `${path}.${i}`;
        return (
          <div key={i} className="rounded-[0.9rem] border border-(--rule) bg-white p-4">
            <div className="flex flex-wrap items-start gap-3">
              <label className="min-w-[9rem] flex-1">
                <span className={`${LABEL} mb-1.5 block`}>Hours</span>
                <select
                  value={p.hours}
                  onChange={(e) => set(i, { hours: e.target.value })}
                  aria-invalid={!!errors[`${at}.hours`]}
                  className={`${INPUT} font-serif text-[1.1rem]`}
                >
                  {HOURS.map(String)
                    .filter((h) => h === p.hours || !used.has(h))
                    .map((h) => (
                      <option key={h} value={h}>
                        {hoursLabel(Number(h))}
                      </option>
                    ))}
                </select>
                {err(errors, `${at}.hours`)}
              </label>
              <button type="button" className={`${ICON_BTN} mt-7 hover:bg-[#a52a2a]/10! hover:text-[#a52a2a]!`} aria-label="Delete this package" title="Delete" onClick={() => remove(i)}>
                <Icon name="trash" className="size-4" />
              </button>
            </div>
            <div className="mt-4 border-t border-(--rule) pt-4">
              <span className={`${LABEL} mb-2 block`}>Services in {hoursLabel(Number(p.hours)).toLowerCase()}</span>
              <CategoryChecks value={p.services ?? []} onChange={(services) => set(i, { services })} label={`Services in the ${hoursLabel(Number(p.hours))} package`} />
              {err(errors, `${at}.services`)}
            </div>
          </div>
        );
      })}
      {free.length > 0 && (
        <button type="button" className={LINE} onClick={add}>
          <Icon name="plus" className="size-4" /> Add a package
        </button>
      )}
    </div>
  );
}
