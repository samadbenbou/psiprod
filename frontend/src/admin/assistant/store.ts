import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "../../lib/api";
import type { Line } from "../biz/types";

/**
 * Shared state of the admin assistant: on / off (remembered in this browser), panel open, the form that is open on
 * the screen (so the assistant can fill it) and the hand-off of pre-filled data to the normal forms ("Modifier").
 */

const ENABLED_KEY = "psi_assistant_enabled";
const PREFILL_KEY = "psi_assistant_prefill";
const PREFILL_EVENT = "psi:assistant-prefill";

/** Where the user dragged the round button: share of the free width and height (0 to 1). Phones and computers apart. */
export type ButtonPlace = { x: number; y: number };
type Places = { phone?: ButtonPlace; desktop?: ButtonPlace };
const PLACE_KEY = "psi_assistant_place";

/** The button was dropped on the cross: hidden until the app or the tab is opened again. */
const HIDDEN_KEY = "psi_assistant_hidden";
const WIDE_KEY = "psi_assistant_wide";

type State = { enabled: boolean; hidden: boolean; open: boolean; form: FormBridge | null; places: Places; /** computers: large window, or panel on the side */ wide: boolean };

function readPlaces(): Places {
  const ok = (p?: ButtonPlace) => (p && [p.x, p.y].every((n) => typeof n === "number" && n >= 0 && n <= 1) ? p : undefined);
  try {
    const v = JSON.parse(localStorage.getItem(PLACE_KEY) || "{}") as Places;
    return { phone: ok(v?.phone), desktop: ok(v?.desktop) };
  } catch {
    return {};
  }
}

const readWide = () => {
  try {
    return localStorage.getItem(WIDE_KEY) !== "0";
  } catch {
    return true;
  }
};

function readEnabled() {
  try {
    return localStorage.getItem(ENABLED_KEY) !== "0";
  } catch {
    return true;
  }
}

const readHidden = () => {
  try {
    return sessionStorage.getItem(HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
};

let state: State = { enabled: readEnabled(), hidden: readHidden(), open: false, form: null, places: readPlaces(), wide: readWide() };
const subs = new Set<() => void>();
const emit = (next: Partial<State>) => {
  state = { ...state, ...next };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** "⌘J" on Apple devices, "Ctrl+J" elsewhere. */
export const shortcutLabel = () => (typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘J" : "Ctrl+J");

export function useAssistant() {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/** Turn the assistant on or off (the floating button disappears when off). */
export function setAssistantEnabled(on: boolean) {
  try {
    localStorage.setItem(ENABLED_KEY, on ? "1" : "0");
  } catch {
    /* private mode */
  }
  if (on) hideButton(false);
  emit({ enabled: on, open: on ? state.open : false });
}

export function hideButton(hidden = true) {
  try {
    if (hidden) sessionStorage.setItem(HIDDEN_KEY, "1");
    else sessionStorage.removeItem(HIDDEN_KEY);
  } catch {
    /* private mode */
  }
  if (state.hidden !== hidden) emit({ hidden });
}

export function setAssistantOpen(open: boolean) {
  emit({ open: open && state.enabled, ...(open ? { wide: readWide() } : {}) });
}

/** Large window or side panel. `keep`: remember it on this device. */
export function setAssistantWide(wide: boolean, keep = true) {
  if (keep) {
    try {
      localStorage.setItem(WIDE_KEY, wide ? "1" : "0");
    } catch {
      /* private mode */
    }
  }
  emit({ wide });
}

/** Remember where the round button was dropped. */
export function placeButton(on: keyof Places, place: ButtonPlace) {
  setPlaces({ ...state.places, [on]: place });
}
/** Put the round button back in its corner. */
export const resetButton = () => setPlaces({});
function setPlaces(places: Places) {
  try {
    localStorage.setItem(PLACE_KEY, JSON.stringify(places));
  } catch {
    /* private mode */
  }
  emit({ places });
}

/* ------------------------------------------------------------------ server status */

/**
 * What the server says: AI configured (`enabled`), it reads photos in the chat (`photos`) and ID cards (`scan`), it writes down voice recordings (`record`),
 * admin (shown the set-up help), sections the user can use.
 */
export type AiStatus = { enabled: boolean; photos: boolean; scan: boolean; record: boolean; admin: boolean; can: { biz: boolean; staff: boolean } };
let statusP: Promise<AiStatus | null> | null = null;
let statusV: AiStatus | null | undefined;

export function loadAiStatus(force = false) {
  if (!statusP || force)
    statusP = api<AiStatus>("admin/assistant").then(
      (v) => (statusV = v),
      () => {
        statusP = null;
        return (statusV = null);
      },
    );
  return statusP;
}

/** `undefined` while loading, `null` when the status could not be read. */
export function useAiStatus() {
  const [s, setS] = useState(statusV);
  useEffect(() => {
    let alive = true;
    void loadAiStatus().then((v) => alive && setS(v));
    return () => {
      alive = false;
    };
  }, []);
  return s;
}

/* ------------------------------------------------------------------ open form bridge */

/** Staff fields the assistant can fill (see api/_lib/assistant.js STAFF_PROPS). */
export type StaffFill = Record<string, string | number>;
/** Field confidence after an ID card scan: highlighted in the form until the user edits the field. */
export type Confidence = "high" | "medium" | "low";

export type FormBridge = {
  kind: "staff";
  /** Fill the open form (never saves it). `images` are the ID card photos of a scan, kept as private files on save. */
  apply: (fields: StaffFill, o?: { confidence?: Record<string, Confidence>; images?: CinImages }) => void;
};

export type CinImages = { front?: Blob | null; back?: Blob | null };

/** Register the form that is open on the screen (one at a time); returns the cleanup. */
export function useFormBridge(bridge: FormBridge | null) {
  const ref = useRef(bridge);
  ref.current = bridge;
  const active = !!bridge;
  useEffect(() => {
    if (!active) return;
    const proxy: FormBridge = { kind: "staff", apply: (f, o) => ref.current?.apply(f, o) };
    emit({ form: proxy });
    return () => {
      if (state.form === proxy) emit({ form: null });
    };
  }, [active]);
}

export const openForm = () => state.form;

/** ID card photos handed to the staff form opened with "Modifier" (blobs cannot go through sessionStorage). */
let stashed: CinImages | null = null;
export const stashImages = (i: CinImages | null) => {
  stashed = i;
};
export const takeImages = () => {
  const i = stashed;
  stashed = null;
  return i;
};

/* ------------------------------------------------------------------ pre-filled forms ("Modifier") */

export type PrefillKind = "quote" | "invoice" | "client" | "staff";
export type DocPrefill = Partial<{
  client_id: number | null;
  date: string;
  due_date: string;
  subject: string;
  currency: "MAD" | "EUR" | "USD" | "GBP" | "DZD";
  tax_mode: "ht" | "ttc";
  lines: Line[];
  discount_type: "percent" | "amount";
  discount_value: number;
  notes: string;
}>;

/** Store data for a form, then open it with navigate(): the page picks it up with usePrefill(). */
export function sendPrefill(kind: PrefillKind, data: unknown) {
  try {
    sessionStorage.setItem(PREFILL_KEY, JSON.stringify({ kind, data, at: Date.now() }));
  } catch {
    /* ignore */
  }
  // Already on that page: it is told directly.
  window.dispatchEvent(new CustomEvent(PREFILL_EVENT, { detail: kind }));
}

function takePrefill<T>(kind: PrefillKind): T | null {
  try {
    const raw = sessionStorage.getItem(PREFILL_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as { kind: string; data: T; at: number };
    if (p.kind !== kind) return null;
    sessionStorage.removeItem(PREFILL_KEY);
    return Date.now() - p.at < 10 * 60_000 ? p.data : null;
  } catch {
    return null;
  }
}

/**
 * Apply data sent by the assistant to this page's form, once the page is `ready`
 * (on arrival, or later when the assistant sends data while the page is open).
 */
export function usePrefill<T>(kind: PrefillKind, ready: boolean, apply: (data: T) => void) {
  const fn = useRef(apply);
  fn.current = apply;
  useEffect(() => {
    if (!ready) return;
    const run = () => {
      const d = takePrefill<T>(kind);
      if (d) fn.current(d);
    };
    run();
    const h = (e: Event) => (e as CustomEvent).detail === kind && run();
    window.addEventListener(PREFILL_EVENT, h);
    return () => window.removeEventListener(PREFILL_EVENT, h);
  }, [kind, ready]);
}
