"use client";

// One way to tell people what happened, for the website, the admin panel and the SEO studio: small toasts for
// "saved" and "failed", and a window for questions that need an answer. Every page uses these functions.
//
// Built on the browser's own <dialog> and popover, not a library: both sit in the top layer, above everything on the
// page and above a form window (itself a <dialog>) that is already open. The page behind is darkened and cannot be
// clicked, Esc means "Cancel", and nothing is drawn twice (SweetAlert placed inside a <dialog> could leave a ghost
// frame of itself on the screen in Chrome). The look is in globals.css (.ss-*).

export type NoticeIcon = "success" | "error" | "warning" | "info" | "question";

// ── icons ───────────────────────────────────────────────────────────────────

const SVG = "http://www.w3.org/2000/svg";
const MARKS: Record<NoticeIcon, string> = {
  success: "m8 12.5 3 3 5.5-6.5",
  error: "M9 9l6 6M15 9l-6 6",
  warning: "M12 7v6.5M12 16.6v.01",
  info: "M12 11v5.5M12 7.6v.01",
  question: "M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4M12 16.6v.01",
};

function iconOf(kind: NoticeIcon, size: "big" | "small") {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", `ss-icon ss-icon-${kind} ss-icon-${size}`);
  const ring = document.createElementNS(SVG, "circle");
  ring.setAttribute("cx", "12");
  ring.setAttribute("cy", "12");
  ring.setAttribute("r", "10.5");
  const mark = document.createElementNS(SVG, "path");
  mark.setAttribute("d", MARKS[kind]);
  svg.append(ring, mark);
  return svg;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text; // text, never HTML: names typed by people are shown as they are
  return node;
};

// ── toasts ──────────────────────────────────────────────────────────────────

let shelf: HTMLElement | null = null;
/** Where the toasts go: a popover in the top layer, brought back on top each time (a form window may have opened since) */
function toastShelf() {
  if (!shelf || !shelf.isConnected) {
    shelf = el("div", "ss-toasts");
    shelf.setAttribute("popover", "manual");
    shelf.setAttribute("role", "region");
    shelf.setAttribute("aria-label", "Notifications");
    document.body.append(shelf);
  }
  if (shelf.matches(":popover-open")) shelf.hidePopover();
  shelf.showPopover();
  return shelf;
}

function show(icon: NoticeIcon, title: string, text?: string, ms = 3200) {
  if (typeof document === "undefined") return;
  const box = toastShelf();
  const item = el("div", `ss-toast ss-toast-${icon}`);
  item.setAttribute("role", icon === "error" ? "alert" : "status");
  const body = el("div", "ss-toast-body");
  body.append(el("p", "ss-toast-title", title));
  if (text) body.append(el("p", "ss-toast-text", text));
  const close = el("button", "ss-toast-close");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.textContent = "×";
  const bar = el("span", "ss-toast-bar");
  bar.style.animationDuration = `${ms}ms`;
  item.append(iconOf(icon, "small"), body, close, bar);
  box.append(item);

  // goes by itself after `ms`; waits while the pointer is on it
  let left = ms;
  let started = Date.now();
  let timer = setTimeout(remove, left);
  function remove() {
    clearTimeout(timer);
    item.classList.add("ss-toast-out");
    setTimeout(() => {
      item.remove();
      if (!box.childElementCount && box.matches(":popover-open")) box.hidePopover();
    }, 180);
  }
  item.addEventListener("mouseenter", () => {
    clearTimeout(timer);
    left -= Date.now() - started;
    bar.style.animationPlayState = "paused";
  });
  item.addEventListener("mouseleave", () => {
    started = Date.now();
    timer = setTimeout(remove, Math.max(400, left));
    bar.style.animationPlayState = "running";
  });
  close.addEventListener("click", remove);
}

/** Small messages in the corner that go away by themselves */
export const toast = {
  success: (title: string, text?: string) => show("success", title, text),
  error: (title: string, text?: string) => show("error", title, text, 6000),
  warning: (title: string, text?: string) => show("warning", title, text, 5000),
  info: (title: string, text?: string) => show("info", title, text),
};

// ── questions ───────────────────────────────────────────────────────────────

/** One question at a time: another one asked meanwhile is answered "no" */
let asking = false;
/** True while a question is on the screen: Esc and clicks belong to it, not to the window behind */
export const isAsking = () => asking;

type Ask = {
  title: string;
  text?: string;
  /** the words on the button that does it */
  confirm?: string;
  cancel?: string;
  /** a red button, for what cannot be undone */
  danger?: boolean;
  icon?: NoticeIcon;
};
type Run = () => Promise<{ ok: true } | { ok: false; error: string }>;

/**
 * The window: a question with its buttons. With `run`, "yes" does it while the button shows a spinner, and the window
 * stays open with the error if it fails. `cancel: null`: one button only (an alert).
 */
function ask({ title, text, confirm = "Yes", cancel = "Cancel", danger, icon = danger ? "warning" : "question", run }: Omit<Ask, "cancel"> & { cancel?: string | null; run?: Run }) {
  if (typeof document === "undefined" || asking) return Promise.resolve(false);
  asking = true;
  return new Promise<boolean>((resolve) => {
    const dialog = el("dialog", "ss-dialog");
    const popup = el("div", "ss-popup");
    const heading = el("h2", "ss-title", title);
    heading.id = `ss-t-${Date.now()}`;
    dialog.setAttribute("aria-labelledby", heading.id);
    popup.append(iconOf(icon, "big"), heading);
    if (text) {
      const p = el("p", "ss-text", text);
      p.id = `${heading.id}-d`;
      dialog.setAttribute("aria-describedby", p.id);
      popup.append(p);
    }
    const problem = el("p", "ss-validation");
    problem.setAttribute("role", "alert");
    problem.hidden = true;
    const actions = el("div", "ss-actions");
    const no = cancel === null ? null : el("button", "ss-btn ss-btn-cancel", cancel);
    const yes = el("button", `ss-btn ${danger ? "ss-btn-danger" : "ss-btn-confirm"}`, confirm);
    if (no) no.type = "button";
    yes.type = "button";
    if (no) actions.append(no);
    actions.append(yes);
    popup.append(problem, actions);
    dialog.append(popup);
    document.body.append(dialog);

    let loading = false;
    const finish = (answer: boolean) => {
      if (loading) return;
      dialog.classList.add("ss-out");
      setTimeout(() => {
        dialog.close();
        dialog.remove();
        asking = false;
        resolve(answer);
      }, 110);
    };

    no?.addEventListener("click", () => finish(false));
    yes.addEventListener("click", async () => {
      if (!run) return finish(true);
      loading = true;
      problem.hidden = true;
      yes.disabled = true;
      if (no) no.disabled = true;
      yes.classList.add("ss-loading");
      yes.setAttribute("aria-busy", "true");
      let ok = false;
      try {
        const r = await run();
        if (r.ok) ok = true;
        else problem.textContent = r.error;
      } catch {
        problem.textContent = "Something went wrong. Please try again.";
      }
      loading = false;
      yes.disabled = false;
      if (no) no.disabled = false;
      yes.classList.remove("ss-loading");
      yes.removeAttribute("aria-busy");
      if (ok) finish(true);
      else problem.hidden = false;
    });
    // Esc is "Cancel" (nothing while it is being done); a click beside the window does nothing
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      if (!loading) finish(false);
    });

    dialog.showModal();
    // what cannot be undone starts on "Cancel", so Enter does not do it by accident
    (danger && no ? no : yes).focus();
  });
}

/** Asks a yes-or-no question in a window; true on yes */
export const confirmAction = (question: Ask) => ask(question);

/**
 * Asks, then does it while the window shows a spinner. The window stays open with the error if it fails.
 * Resolves to true once it is done.
 */
export const confirmAndRun = ({ run, ...question }: Ask & { run: Run }) => ask({ ...question, run });

/** A window with a message and one button, for what must not be missed */
export const alertBox = async (icon: NoticeIcon, title: string, text?: string) => {
  await ask({ icon, title, text, confirm: "OK", cancel: null });
};

/**
 * The × or Cancel of a form window: it always asks before closing. With unsaved changes the question warns that they
 * are lost; without, it only checks the click was meant. True: close it.
 */
export function askToClose(changed: boolean, lost: string) {
  return confirmAction(
    changed
      ? { title: "Close without saving?", text: lost, confirm: "Close", cancel: "Keep editing", danger: true }
      : { title: "Close this form?", text: "Nothing was changed.", confirm: "Close", cancel: "Keep editing" },
  );
}
