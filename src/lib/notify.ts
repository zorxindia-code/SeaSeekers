"use client";

import Swal, { type SweetAlertIcon, type SweetAlertOptions } from "sweetalert2";

// One way to tell people what happened, for the website, the admin panel and the SEO studio:
// small toasts for "saved" and "failed", and a SweetAlert window for questions that need an answer.
// Their look is in globals.css (.swal2-*), so they follow the tone of the side they are shown on.

/**
 * Where a SweetAlert goes. An open <dialog> sits in the browser's top layer and makes the rest of the page inert,
 * so an alert in <body> would be hidden behind it and could not be clicked: it goes into the topmost open dialog.
 */
const host = (): HTMLElement => {
  const open = document.querySelectorAll<HTMLDialogElement>("dialog[open]");
  return open[open.length - 1] ?? document.body;
};

const base: SweetAlertOptions = {
  buttonsStyling: false,
  customClass: {
    popup: "ss-popup",
    title: "ss-title",
    htmlContainer: "ss-text",
    confirmButton: "ss-btn ss-btn-confirm",
    cancelButton: "ss-btn ss-btn-cancel",
    denyButton: "ss-btn ss-btn-cancel",
    actions: "ss-actions",
    validationMessage: "ss-validation",
  },
};

const toaster = Swal.mixin({
  ...base,
  toast: true,
  position: "top-end",
  showConfirmButton: false,
  showCloseButton: true,
  timer: 3200,
  timerProgressBar: true,
  customClass: { ...base.customClass, popup: "ss-popup ss-toast", title: "ss-toast-title", htmlContainer: "ss-toast-text" },
  didOpen: (el) => {
    el.addEventListener("mouseenter", Swal.stopTimer);
    el.addEventListener("mouseleave", Swal.resumeTimer);
  },
});

/**
 * SweetAlert shows one window at a time: a second question, or a toast, would take the place of the question on the
 * screen, half drawn over it. So there is one question at a time (another one asked meanwhile is answered "no"), and a
 * toast that comes while a question is open (an upload that finished) waits until it is answered.
 */
let asking = false;
const waiting: (() => void)[] = [];
/** True while a question is on the screen: Esc and clicks belong to it, not to the window behind */
export const isAsking = () => asking;
async function oneAtATime<T>(fire: () => Promise<T>, none: T): Promise<T> {
  if (asking) return none;
  asking = true;
  try {
    return await fire();
  } finally {
    asking = false;
    waiting.splice(0).forEach((later) => later());
  }
}

const show = (icon: SweetAlertIcon, title: string, text?: string, timer?: number): void => {
  if (asking) return void waiting.push(() => show(icon, title, text, timer));
  void toaster.fire({ icon, title, text, target: host(), ...(timer ? { timer } : {}) });
};

/** Small messages in the corner that go away by themselves */
export const toast = {
  success: (title: string, text?: string) => show("success", title, text),
  error: (title: string, text?: string) => show("error", title, text, 6000),
  warning: (title: string, text?: string) => show("warning", title, text, 5000),
  info: (title: string, text?: string) => show("info", title, text),
};

type Ask = {
  title: string;
  text?: string;
  /** the words on the button that does it */
  confirm?: string;
  cancel?: string;
  /** a red button, for what cannot be undone */
  danger?: boolean;
  icon?: SweetAlertIcon;
};

/** Asks a yes-or-no question in a window; true on yes */
export function confirmAction({ title, text, confirm = "Yes", cancel = "Cancel", danger, icon = danger ? "warning" : "question" }: Ask) {
  return oneAtATime(() => fireQuestion({ title, text, confirm, cancel, danger, icon }), false);
}
async function fireQuestion({ title, text, confirm, cancel, danger, icon }: Ask) {
  const answer = await Swal.fire({
    ...base,
    target: host(),
    icon,
    title,
    text,
    showCancelButton: true,
    confirmButtonText: confirm,
    cancelButtonText: cancel,
    reverseButtons: true,
    focusCancel: danger,
    customClass: { ...base.customClass, confirmButton: `ss-btn ${danger ? "ss-btn-danger" : "ss-btn-confirm"}` },
  });
  return answer.isConfirmed;
}

/**
 * Asks, then does it while the window shows a spinner. The window stays open with the error if it fails.
 * Resolves to true once it is done.
 */
export function confirmAndRun(question: Ask & { run: () => Promise<{ ok: true } | { ok: false; error: string }> }) {
  return oneAtATime(() => fireAndRun(question), false);
}
async function fireAndRun({ run, ...ask }: Ask & { run: () => Promise<{ ok: true } | { ok: false; error: string }> }) {
  const answer = await Swal.fire({
    ...base,
    target: host(),
    icon: ask.icon ?? (ask.danger ? "warning" : "question"),
    title: ask.title,
    text: ask.text,
    showCancelButton: true,
    confirmButtonText: ask.confirm ?? "Yes",
    cancelButtonText: ask.cancel ?? "Cancel",
    reverseButtons: true,
    focusCancel: ask.danger,
    showLoaderOnConfirm: true,
    allowOutsideClick: () => !Swal.isLoading(),
    allowEscapeKey: () => !Swal.isLoading(),
    customClass: { ...base.customClass, confirmButton: `ss-btn ${ask.danger ? "ss-btn-danger" : "ss-btn-confirm"}` },
    preConfirm: async () => {
      const r = await run();
      if (!r.ok) Swal.showValidationMessage(r.error);
      return r.ok;
    },
  });
  return answer.isConfirmed;
}

/** A window with a message and one button, for what must not be missed */
export const alertBox = (icon: SweetAlertIcon, title: string, text?: string) =>
  oneAtATime(async () => void (await Swal.fire({ ...base, target: host(), icon, title, text, confirmButtonText: "OK" })), undefined);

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
