"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { askToClose, confirmAction, toast } from "@/lib/notify";
import { send } from "@/lib/studio/client";
import { Badge, CARD, DANGER, GOLD, Icon, INPUT, LINE, Modal, Note } from "./ui";

type Role = "ADMIN" | "SEO";
type Account = { id: string; name: string; email: string; role: Role; active: boolean; lastLogin: string | null };

/** A field with its label. A password has a button that shows what was typed, and hides it again. */
function Input({ label, error, hint, type, ...props }: { label: string; error?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const password = type === "password";
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[0.875rem] font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          {...props}
          id={id}
          type={password && shown ? "text" : type}
          aria-invalid={!!error}
          aria-describedby={note ? `${id}-note` : undefined}
          className={`${INPUT} ${password ? "pr-12!" : ""}`}
          {...(password && { spellCheck: false, autoCapitalize: "none" })}
        />
        {password && (
          <button
            type="button"
            onClick={() => setShown(!shown)}
            aria-label={shown ? "Hide password" : "Show password"}
            title={shown ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 grid w-12 cursor-pointer place-items-center rounded-r-[0.8rem] text-(--mute) transition-colors hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent)"
          >
            <Icon name={shown ? "eyeoff" : "eye"} className="size-5" />
          </button>
        )}
      </div>
      {note && (
        <span id={`${id}-note`} className={`mt-1.5 block text-[0.8125rem] ${error ? "text-[#a52a2a]" : "text-(--mute)"}`}>
          {note}
        </span>
      )}
    </div>
  );
}

/** Sends the fields of a form; shows what the server says about each */
function useForm(method: string, url: string, onDone: () => void, extra: Record<string, string> = {}, success?: string) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    const r = await send(method, url, { ...Object.fromEntries(new FormData(form)), ...extra });
    setBusy(false);
    setErrors(r.ok ? {} : (r.fields ?? {}));
    setError(r.ok ? "" : r.error);
    if (!r.ok && !r.fields) toast.error(url.endsWith("/login") ? "Sign-in failed" : "Not done", r.error);
    if (r.ok) {
      if (success) toast.success(success);
      form.reset();
      onDone();
    }
  };
  return { errors, error, busy, submit };
}

export function LoginForm({ next, area }: { next: string; area: Role }) {
  const f = useForm("POST", "/api/studio/auth/login", () => window.location.assign(next), { area });
  return (
    <form onSubmit={f.submit} className="space-y-5">
      <Input label="Email" name="email" type="email" autoComplete="username" required autoFocus error={f.errors.email} />
      <Input label="Password" name="password" type="password" autoComplete="current-password" required error={f.errors.password} />
      <button type="submit" className={`${GOLD} w-full py-3`} disabled={f.busy}>
        {f.busy ? "Signing in…" : "Sign in"}
      </button>
      <Note text={f.error} bad />
    </form>
  );
}

export function PasswordForm() {
  const [done, setDone] = useState(false);
  const f = useForm("PUT", "/api/studio/account/password", () => setDone(true), {}, "Password changed");
  return (
    <form onSubmit={f.submit} className={`${CARD} max-w-lg space-y-5 p-5 sm:p-7`}>
      <Input label="Current password" name="current" type="password" autoComplete="current-password" required error={f.errors.current} />
      <Input label="New password" name="password" type="password" autoComplete="new-password" required error={f.errors.password} hint="12 characters or more" />
      <button type="submit" className={GOLD} disabled={f.busy}>
        Change password
      </button>
      <Note text={f.error || (done ? "Changed. Other browsers were signed out." : "")} bad={!!f.error} />
    </form>
  );
}

const roleSelect = (props: React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...props} className={INPUT}>
    <option value="SEO">SEO specialist</option>
    <option value="ADMIN">Admin</option>
  </select>
);

/** A window's × always asks first, like every other form of the panel; it warns when something was typed */
function useCloseGuard(onClose: () => void, text: string) {
  const [typed, setTyped] = useState(false);
  const close = async () => {
    if (!(await askToClose(typed, text))) return;
    onClose();
  };
  return { close, onInput: () => setTyped(true) };
}

function NewUser({ onClose }: { onClose: () => void }) {
  const guard = useCloseGuard(onClose, "This user will not be added.");
  const router = useRouter();
  const f = useForm(
    "POST",
    "/api/studio/users",
    () => {
      onClose();
      router.refresh();
    },
    {},
    "User added",
  );
  return (
    <Modal title="Add a user" onClose={guard.close}>
      <form onSubmit={f.submit} onInput={guard.onInput} className="space-y-5">
        <Input label="Name" name="name" required error={f.errors.name} />
        <Input label="Email" name="email" type="email" required error={f.errors.email} />
        <label className="block">
          <span className="mb-1.5 block text-[0.875rem] font-medium">Role</span>
          {roleSelect({ name: "role", defaultValue: "SEO" })}
        </label>
        <Input label="Password" name="password" type="password" autoComplete="new-password" required error={f.errors.password} hint="12 characters or more" />
        <button type="submit" className={GOLD} disabled={f.busy}>
          Add user
        </button>
        <Note text={f.error} bad />
      </form>
    </Modal>
  );
}

function EditUser({ account, onClose }: { account: Account; onClose: () => void }) {
  const guard = useCloseGuard(onClose, "The changes will not be saved.");
  const router = useRouter();
  const f = useForm(
    "PATCH",
    `/api/studio/users/${account.id}`,
    () => {
      onClose();
      router.refresh();
    },
    {},
    "User changed",
  );
  return (
    <Modal title={`Edit ${account.name}`} onClose={guard.close}>
      <form onSubmit={f.submit} onInput={guard.onInput} className="space-y-5">
        <Input label="Name" name="name" defaultValue={account.name} required error={f.errors.name} />
        <Input label="Email" name="email" type="email" defaultValue={account.email} required error={f.errors.email} hint="They sign in with this email" />
        <button type="submit" className={GOLD} disabled={f.busy}>
          Save
        </button>
        <Note text={f.error} bad />
      </form>
    </Modal>
  );
}

function NewPassword({ account, onClose }: { account: Account; onClose: () => void }) {
  const f = useForm("PATCH", `/api/studio/users/${account.id}`, onClose, {}, `New password set for ${account.name}`);
  const guard = useCloseGuard(onClose, "The new password will not be set.");
  return (
    <Modal title={`New password for ${account.name}`} onClose={guard.close}>
      <form onSubmit={f.submit} onInput={guard.onInput} className="space-y-5">
        <Input label="New password" name="password" type="password" autoComplete="new-password" required error={f.errors.password} hint="12 characters or more. Signs this user out everywhere." />
        <button type="submit" className={GOLD} disabled={f.busy}>
          Set password
        </button>
        <Note text={f.error} bad />
      </form>
    </Modal>
  );
}

export function UserList({ accounts, me }: { accounts: Account[]; me: string }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [resetting, setResetting] = useState<Account | null>(null);
  const [error, setError] = useState("");

  const run = async (method: string, id: string, data: unknown, success: string) => {
    const r = await send(method, `/api/studio/users/${id}`, data);
    setError(r.ok ? "" : r.error);
    if (!r.ok) return toast.error("Not done", r.error);
    toast.success(success);
    router.refresh();
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" className={`${GOLD} max-sm:w-full`} onClick={() => setAdding(true)}>
          Add a user
        </button>
        <Note text={error} bad />
      </div>
      <ul className={`${CARD} mt-5 divide-y divide-(--rule)`}>
        {accounts.map((a) => (
          // phones and tablets: who on top, the role and buttons below; wide screens: one line
          <li key={a.id} className="grid items-center gap-x-6 gap-y-4 p-4 sm:p-5 xl:grid-cols-[minmax(0,1fr)_11rem_auto]">
            <div className="flex min-w-0 items-start gap-3">
              <span
                aria-hidden
                className={`grid size-10 shrink-0 place-items-center rounded-full text-[0.875rem] font-semibold ${
                  a.role === "ADMIN" ? "bg-navy-deep text-white" : "bg-[#d3e9e7] text-[#08656b]"
                } ${a.active ? "" : "opacity-50"}`}
              >
                {a.name
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-[0.9375rem] font-medium">
                  {a.name}
                  {a.id === me && <Badge tone="calm">You</Badge>}
                  {!a.active && <Badge tone="warn">Turned off</Badge>}
                </p>
                <p className="break-all text-[0.875rem] text-(--mute)">{a.email}</p>
                <p className="text-[0.8125rem] text-(--mute)">{a.lastLogin ? `Last signed in ${a.lastLogin}` : "Never signed in"}</p>
              </div>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center xl:contents">
              <div className="sm:w-44 xl:w-auto">
                {roleSelect({
                  "aria-label": `Role of ${a.name}`,
                  value: a.role,
                  disabled: a.id === me,
                  onChange: (e) => run("PATCH", a.id, { role: e.target.value }, `${a.name} is now ${e.target.value === "ADMIN" ? "an admin" : "an SEO specialist"}`),
                })}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <button type="button" className={`${LINE} max-sm:justify-center max-sm:px-2 max-sm:text-[0.8125rem]`} onClick={() => setEditing(a)}>
                  Edit
                </button>
                <button type="button" className={`${LINE} max-sm:justify-center max-sm:px-2 max-sm:text-[0.8125rem]`} onClick={() => setResetting(a)}>
                  <span className="sm:hidden">{a.id === me ? "New password" : "Password"}</span>
                  <span className="max-sm:hidden">New password</span>
                </button>
                {a.id !== me && (
                  <>
                    <button
                      type="button"
                      className={`${LINE} max-sm:justify-center max-sm:px-2 max-sm:text-[0.8125rem]`}
                      onClick={async () =>
                        (!a.active ||
                          (await confirmAction({
                            title: `Turn off ${a.name}?`,
                            text: "They are signed out and cannot sign in until the account is turned on again.",
                            confirm: "Turn off",
                            danger: true,
                          }))) &&
                        run("PATCH", a.id, { active: !a.active }, a.active ? `${a.name} turned off` : `${a.name} turned on`)
                      }
                    >
                      {a.active ? "Turn off" : "Turn on"}
                    </button>
                    <button
                      type="button"
                      className={`${DANGER} max-sm:justify-center max-sm:px-2 max-sm:text-[0.8125rem]`}
                      onClick={async () =>
                        (await confirmAction({
                          title: "Delete this account?",
                          text: `The account of ${a.name} will be deleted. This cannot be undone.`,
                          confirm: "Yes, delete it",
                          danger: true,
                        })) && run("DELETE", a.id, undefined, `Account of ${a.name} deleted`)
                      }
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {adding && <NewUser onClose={() => setAdding(false)} />}
      {editing && <EditUser account={editing} onClose={() => setEditing(null)} />}
      {resetting && <NewPassword account={resetting} onClose={() => setResetting(null)} />}
    </>
  );
}
