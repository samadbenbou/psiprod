/**
 * Floating AI assistant of the admin: text or voice prompts, photos (ID card scan), proposals confirmed on cards.
 * - Round button at the bottom end of the screen (raised above sticky save bars and dialog footers). It can be dragged
 *   anywhere, or moved with the arrow keys; the place is remembered on this device.
 * - Large window on desktop (or a panel on the side, beside the open form or page), full screen on phones. Ctrl/Cmd + J toggles it.
 * - Voice: a screen of its own (Orb.tsx, VoiceStage) while the user speaks and the answer is prepared.
 * - "Désactiver l’assistant" hides everything (remembered in this browser); turn it back on in Mon compte or with
 *   Ctrl/Cmd + J. Every action stays available manually.
 */
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { api, ApiError } from "../../lib/api";
import { cn } from "../../lib/utils";
import { useAdmin } from "../context";
import type { Section } from "../roles";
import { tr, uiLang } from "../i18n";
import { Icon, IconButton, errorMessage, useFeedback } from "../ui";
import { ProposalView, proposalSummary, type Proposal } from "./Cards";
import { CinScanBox, type ScanOutcome } from "./CinScan";
import { AIcon } from "./icons";
import { Orb, Sparkles, VoiceStage } from "./Orb";
import { downscale, type Shot } from "./image";
import { VOICE_LANGS, readVoiceLang, saveVoiceLang, useSpeech, type SpeechError, type VoiceLang } from "./speech";
import { loadAiStatus, openForm, placeButton, setAssistantEnabled, setAssistantOpen, setAssistantWide, shortcutLabel, useAiStatus, useAssistant, type AiStatus } from "./store";

type Img = { url: string; base64?: string; blob?: Blob };
type Retry = { text: string; images: Img[]; heard?: string[] };
type Msg =
  | { id: string; role: "user"; text: string; images?: Img[]; photos?: number; voice?: boolean }
  | { id: string; role: "assistant"; text: string; proposals?: Proposal[]; choices?: string[] }
  | { id: string; role: "error"; text: string; retry?: Retry }
  | { id: string; role: "scan" };

type ChatResponse = { reply: string; proposals: Proposal[]; choices?: string[] };

const CHAT_KEY = "psi_assistant_chat";
const MAX_TURNS = 12;
const uid = () => Math.random().toString(36).slice(2, 10);

function loadChat(): Msg[] {
  try {
    const raw = sessionStorage.getItem(CHAT_KEY);
    return raw ? (JSON.parse(raw) as Msg[]).filter((m) => m.role !== "scan") : [];
  } catch {
    return [];
  }
}

/** Conversation kept for this tab only (photos are not kept: their count is). */
function saveChat(msgs: Msg[]) {
  try {
    const slim = msgs
      .filter((m) => m.role !== "scan")
      .slice(-40)
      .map((m) => {
        if (m.role === "user") return { id: m.id, role: m.role, text: m.text, voice: m.voice, photos: (m.images?.length || 0) + (m.photos || 0) };
        if (m.role === "assistant") return { ...m, proposals: m.proposals?.map(({ images: _i, ...p }: Proposal & { images?: unknown }) => p) };
        if (m.role === "error") return { id: m.id, role: m.role, text: m.text };
        return m;
      });
    sessionStorage.setItem(CHAT_KEY, JSON.stringify(slim));
  } catch {
    /* storage full or blocked */
  }
}

function useMobile() {
  const q = "(max-width: 639px)";
  const [m, setM] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const h = () => setM(mq.matches);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, []);
  return m;
}

/** How much to raise the round button so it never covers a sticky save bar or a dialog footer. */
function useLift(active: boolean, mobile: boolean) {
  const [lift, setLift] = useState(0);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let later = 0;
    const measure = () => {
      raf = 0;
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const size = mobile ? 48 : 56;
      const gap = mobile ? 16 : 24;
      const rtl = document.documentElement.dir === "rtl";
      const x1 = rtl ? gap : vw - gap - size;
      const x2 = x1 + size;
      let need = 0;
      document.querySelectorAll<HTMLElement>(".sticky.bottom-4, [role=dialog] footer, [data-assistant-avoid]").forEach((el) => {
        if (el.closest("[data-assistant-panel]")) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.right < x1 - 8 || r.left > x2 + 8) return;
        if (r.top < vh - gap + 4 && r.bottom > vh - gap - size - 8) need = Math.max(need, vh - r.top + 12 - gap);
      });
      setLift((v) => (Math.abs(v - need) > 1 ? Math.max(0, Math.round(need)) : v));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
      window.clearTimeout(later);
      later = window.setTimeout(measure, 350); // after dialog / bar animations
    };
    schedule();
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      mo.disconnect();
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(raf);
      window.clearTimeout(later);
    };
  }, [active, mobile]);
  return lift;
}

const EDGE = 8;
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(min, max), Math.max(min, v));

/** The area where the round button can go: below the status bar and above the tab bar of the app. */
function buttonArea(size: number) {
  const top = (parseFloat(getComputedStyle(document.body).paddingTop) || 0) + EDGE;
  const bar = document.querySelector("[data-assistant-avoid]")?.getBoundingClientRect();
  const bottom = bar?.height ? bar.top : window.innerHeight;
  return { left: EDGE, top, width: Math.max(1, document.documentElement.clientWidth - size - 2 * EDGE), height: Math.max(1, bottom - size - EDGE - top) };
}

/** Dragging of the round button. `at` is its position once the user has moved it. */
function useDrag(mobile: boolean, active: boolean) {
  const { places } = useAssistant();
  const key = mobile ? "phone" : "desktop";
  const place = places[key];
  const size = mobile ? 48 : 56;
  const [live, setLive] = useState<{ left: number; top: number } | null>(null);
  const [, redraw] = useState(0);
  const from = useRef<{ id: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const dragged = useRef(false);

  useEffect(() => {
    if (!active || !place) return;
    const h = () => redraw((n) => n + 1);
    // Once more after the first paint: the tab bar of the app may be drawn after the button.
    const t = window.setTimeout(h, 400);
    window.addEventListener("resize", h);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", h);
    };
  }, [active, place]);

  const within = (left: number, top: number) => {
    const a = buttonArea(size);
    return { left: clamp(left, a.left, a.left + a.width), top: clamp(top, a.top, a.top + a.height) };
  };
  const save = (p: { left: number; top: number }) => {
    const a = buttonArea(size);
    placeButton(key, { x: clamp((p.left - a.left) / a.width, 0, 1), y: clamp((p.top - a.top) / a.height, 0, 1) });
  };

  let at = live;
  if (!at && place) {
    const a = buttonArea(size);
    at = { left: a.left + place.x * a.width, top: a.top + place.y * a.height };
  }

  const finish = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const f = from.current;
    if (!f || f.id !== e.pointerId) return;
    from.current = null;
    if (f.moved && live) save(live);
    setLive(null);
  };

  return {
    at,
    dragging: !!live,
    /** True once after a drag: the click that ends it must not open the panel. */
    wasDragged: () => {
      const v = dragged.current;
      dragged.current = false;
      return v;
    },
    handlers: {
      onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
        dragged.current = false;
        if (e.button !== 0 || from.current) return;
        const b = e.currentTarget;
        const r = b.getBoundingClientRect();
        // From the centre: the button may be scaled at this moment.
        from.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left + r.width / 2 - size / 2, top: r.top + r.height / 2 - size / 2, moved: false };
        b.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e: ReactPointerEvent<HTMLButtonElement>) => {
        const f = from.current;
        if (!f || f.id !== e.pointerId) return;
        const dx = e.clientX - f.x;
        const dy = e.clientY - f.y;
        if (!f.moved && Math.hypot(dx, dy) < 8) return;
        f.moved = true;
        dragged.current = true;
        setLive(within(f.left + dx, f.top + dy));
      },
      onPointerUp: finish,
      onPointerCancel: finish,
      onKeyDown: (e: ReactKeyboardEvent<HTMLButtonElement>) => {
        const step = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key];
        if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        save(within(r.left + r.width / 2 - size / 2 + step[0], r.top + r.height / 2 - size / 2 + step[1]));
      },
    },
  };
}

const SPEECH_ERRORS: Record<SpeechError, string> = {
  unsupported: "La dictée vocale n’est pas disponible dans ce navigateur. Utilisez Chrome, Edge ou Safari, ou le micro du clavier de votre téléphone.",
  "not-allowed": "Accès au micro refusé. Autorisez le micro pour ce site dans les réglages du navigateur.",
  "no-speech": "Je n’ai rien entendu. Réessayez en parlant près du micro.",
  network: "La dictée vocale a besoin d’une connexion internet.",
  failed: "La dictée vocale s’est arrêtée. Réessayez.",
};

type Quick = { id: string; icon: string; label: string; text?: string; scan?: boolean; need: "biz" | "staff" | "any" };
const QUICK: Quick[] = [
  { id: "quote", icon: "quote", label: "Créer un devis…", text: "Crée un devis pour ", need: "biz" },
  { id: "invoice", icon: "invoice", label: "Créer une facture…", text: "Crée une facture pour ", need: "biz" },
  { id: "client", icon: "clients", label: "Ajouter un client…", text: "Ajoute le client ", need: "biz" },
  { id: "scan", icon: "idcard", label: "Scanner une CIN…", scan: true, need: "staff" },
  { id: "staff", icon: "team", label: "Ajouter un employé…", text: "Ajoute l’employé ", need: "staff" },
  { id: "email", icon: "mail", label: "Écrire un e-mail…", text: "Écris un e-mail à ", need: "biz" },
  { id: "find", icon: "search", label: "Retrouver un document…", text: "Cherche les factures de ", need: "biz" },
  { id: "open", icon: "external", label: "Ouvrir une page…", text: "Ouvre ", need: "any" },
];

/** Questions in Darija that work at once: "who has not paid?", "how much did we make this month?". */
const ASKS: { text: string; need: Section }[] = [
  { text: "شكون اللي ما خلصش؟", need: "biz" },
  { text: "شحال دخلنا هاد الشهر؟", need: "reports" },
];

const SHORTCUTS: { to: string; icon: string; label: string; need: "biz" | "staff" }[] = [
  { to: "/admin/sales/quotes/new", icon: "quote", label: "Nouveau devis", need: "biz" },
  { to: "/admin/sales/invoices/new", icon: "invoice", label: "Nouvelle facture", need: "biz" },
  { to: "/admin/sales/clients", icon: "clients", label: "Clients", need: "biz" },
  { to: "/admin/staff", icon: "team", label: "Personnel", need: "staff" },
];

/* ------------------------------------------------------------------ main */

export default function AssistantPanel() {
  const { enabled, open } = useAssistant();
  const mobile = useMobile();
  const fabRef = useRef<HTMLButtonElement>(null);

  // Ctrl/Cmd + J: open / close (and turn the assistant back on when it was switched off).
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "j") return;
      e.preventDefault();
      if (!enabled) {
        setAssistantEnabled(true);
        setAssistantOpen(true);
      } else setAssistantOpen(!open);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [enabled, open]);

  const drag = useDrag(mobile, enabled && !open);
  const lift = useLift(enabled && !open && !drag.at, mobile);

  const close = useCallback(() => {
    setAssistantOpen(false);
    window.setTimeout(() => fabRef.current?.focus(), 50);
  }, []);

  if (!enabled) return null;
  return (
    <>
      <AnimatePresence>
        {!open && (
          <motion.button
            ref={fabRef}
            type="button"
            key="fab"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => !drag.wasDragged() && setAssistantOpen(true)}
            {...drag.handlers}
            // Phones may skip the click of the first tap after a drag, so a finger opens the panel itself (and no click follows).
            onTouchEnd={(e) => {
              e.preventDefault();
              if (!drag.wasDragged()) setAssistantOpen(true);
            }}
            style={drag.at ?? { bottom: `calc(env(safe-area-inset-bottom, 0px) + ${(mobile ? 16 : 24) + lift}px)` }}
            className={cn(
              "group fixed z-[105] grid touch-none select-none place-items-center rounded-full text-white shadow-[0_12px_30px_-8px_rgba(237,33,35,0.65)] transition-[bottom,transform] duration-300",
              !drag.at && "end-4 sm:end-6",
              drag.dragging ? "scale-110 cursor-grabbing" : "hover:scale-105 active:scale-95",
              mobile ? "h-12 w-12" : "h-14 w-14",
            )}
            aria-label={tr("Ouvrir l’assistant IA ({key})", { key: shortcutLabel() })}
            title={tr("Assistant IA ({key}) · glissez pour le déplacer", { key: shortcutLabel() })}
          >
            <span className="psi-fab-ping" aria-hidden="true" />
            <span className="psi-fab-ring" aria-hidden="true" />
            <span className="psi-fab-face" aria-hidden="true" />
            <Sparkles className={cn("relative", mobile ? "h-6 w-6" : "h-7 w-7")} />
          </motion.button>
        )}
      </AnimatePresence>
      <AnimatePresence>{open && <Panel key="panel" mobile={mobile} onClose={close} />}</AnimatePresence>
    </>
  );
}

/* ------------------------------------------------------------------ panel */

function Panel({ mobile, onClose }: { mobile: boolean; onClose: () => void }) {
  const fb = useFeedback();
  const nav = useNavigate();
  const loc = useLocation();
  const { user, can } = useAdmin();
  const status = useAiStatus();
  const { wide: wanted, form } = useAssistant();
  // An open staff form stays visible: the assistant fills it.
  const wide = !mobile && wanted && !form;
  const [msgs, setMsgs] = useState<Msg[]>(loadChat);
  const [input, setInput] = useState("");
  const [imgs, setImgs] = useState<Img[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [attachMenu, setAttachMenu] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const base = useRef("");
  const level = useRef(0);
  /** The voice screen covers the conversation until the answer is there. */
  const [stage, setStage] = useState(false);
  const [said, setSaid] = useState("");
  const rtl = document.documentElement.dir === "rtl";

  const ai: AiStatus | null | undefined = status;
  const canBiz = ai ? ai.can.biz : can("biz");
  const canStaff = ai ? ai.can.staff : can("staff");
  const configured = ai?.enabled !== false;

  const photos = !!ai?.photos;

  const [voice, setVoice] = useState<VoiceLang>(readVoiceLang);
  const withBase = (t: string) => (base.current ? `${base.current} ${t}` : t);
  // A spoken command is sent as soon as it is finished: the card that comes back is what the user checks.
  const speech = useSpeech(voice, !!ai?.record, {
    onText: (t) => setInput(withBase(t)),
    onDone: (t, others) => {
      setSaid(withBase(t));
      void send({ text: withBase(t), images: imgs, voice: true, heard: others.map(withBase) });
    },
    onLevel: (v) => (level.current = Math.max(level.current, v)),
    onFail: (e) => setNote(errorMessage(e)),
  });

  useEffect(() => saveChat(msgs), [msgs]);
  useEffect(() => {
    // On phones the keyboard would cover the microphone and the suggestions.
    if (!mobile) taRef.current?.focus();
    else rootRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Keep the latest message in view.
  useEffect(() => {
    const el = listRef.current;
    if (el && msgs.length) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [msgs, busy]);
  // Auto-grow the text box.
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
  }, [input]);
  // The page behind a full screen or a large window does not scroll.
  useEffect(() => {
    if (!mobile && !wide) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobile, wide]);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (speech.error) setNote(SPEECH_ERRORS[speech.error]);
  }, [speech.error]);

  const updateProposal = (msgId: string, pid: string, patch: Partial<Proposal>) =>
    setMsgs((l) => l.map((m) => (m.id === msgId && m.role === "assistant" ? { ...m, proposals: m.proposals?.map((p) => (p.id === pid ? ({ ...p, ...patch } as Proposal) : p)) } : m)));

  const afterNavigate = () => {
    if (mobile) onClose();
    else setAssistantWide(false, false);
  };

  /* ---------------------------------------------------------------- attachments */

  const addFiles = async (files: FileList | File[] | null) => {
    setAttachMenu(false);
    const list = Array.from(files || []).filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    if (!photos) return setNote("Les photos ne sont pas lues par l’IA gratuite. Décrivez votre demande.");
    const room = 2 - imgs.length;
    if (room <= 0) return setNote("Deux photos maximum par message (par exemple recto et verso).");
    const out: Img[] = [];
    for (const f of list.slice(0, room)) {
      try {
        const s: Shot = await downscale(f);
        out.push({ url: s.url, base64: s.base64, blob: s.blob });
      } catch {
        setNote("Impossible de lire cette image. Essayez une autre photo.");
      }
    }
    if (list.length > room) setNote("Deux photos maximum par message (par exemple recto et verso).");
    setImgs((l) => [...l, ...out].slice(0, 2));
    taRef.current?.focus();
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData.files || []).filter((f) => f.type.startsWith("image/"));
    if (files.length) {
      e.preventDefault();
      void addFiles(files);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (configured) void addFiles(e.dataTransfer.files);
  };

  /* ---------------------------------------------------------------- send */

  const send = async (given?: Retry & { voice?: boolean }) => {
    if (busy) return;
    if (speech.listening || speech.writing) speech.cancel();
    const retry = given?.voice ? undefined : given;
    const images = given ? given.images : imgs;
    const text = (given ? given.text : input).trim() || (images.length ? tr("Voici la photo.") : "");
    if (!text) return;
    setNote("");
    const userMsg: Msg = { id: uid(), role: "user", text, images, voice: given?.voice };
    const history = [...msgs.filter((m) => !(retry && m.role === "error")), userMsg];
    setMsgs(history);
    if (!retry) {
      setInput("");
      setImgs([]);
    }
    setBusy(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    const turns = history
      .filter((m): m is Extract<Msg, { role: "user" | "assistant" }> => m.role === "user" || m.role === "assistant")
      .slice(-MAX_TURNS)
      .map((m) => ({ role: m.role, text: m.role === "assistant" ? [m.text, ...(m.proposals || []).map(proposalSummary)].filter(Boolean).join("\n") : m.text }));
    try {
      const form = openForm();
      const r = await api<ChatResponse>("admin/assistant", {
        method: "POST",
        signal: ctrl.signal,
        json: {
          messages: turns,
          images: images.filter((i) => i.base64).map((i) => ({ mime: "image/jpeg", data: i.base64 })),
          lang: uiLang(),
          page: loc.pathname,
          form: form?.kind || "",
          ...(given?.heard ? { heard: given.heard } : {}),
        },
      });
      const photos = images.filter((i) => i.blob);
      const cin = photos.length ? { front: photos[0].blob ?? null, back: photos[1]?.blob ?? null } : undefined;
      let navigated = false;
      const proposals: Proposal[] = (r.proposals || []).map((p) => {
        if (p.type === "fill_form") {
          const f = openForm();
          if (f) {
            f.apply(p.data, { images: cin });
            return { ...p, status: "done" as const };
          }
          return { ...p, type: "create_staff" as const, images: cin, status: "open" as const };
        }
        if (p.type === "create_staff") return { ...p, images: cin, status: "open" as const };
        if (p.type === "navigate" && !navigated) {
          navigated = true;
          nav(p.path);
          return { ...p, status: "done" as const };
        }
        return { ...p, status: "open" as const };
      });
      const replaced = new Set(proposals.filter((p) => p.replaces).map((p) => p.type));
      const drop = (l: Msg[]) => (replaced.size ? l.map((m) => (m.role === "assistant" ? { ...m, proposals: m.proposals?.map((p) => (replaced.has(p.type) && (!p.status || p.status === "open") ? { ...p, status: "cancelled" as const } : p)) } : m)) : l);
      setMsgs((l) => [...drop(l), { id: uid(), role: "assistant", text: r.reply || (proposals.length ? "" : tr("Je n’ai pas compris. Pouvez-vous reformuler ?")), proposals, choices: r.choices }]);
      if (navigated) afterNavigate();
    } catch (e) {
      if (ctrl.signal.aborted) {
        setMsgs((l) => [...l, { id: uid(), role: "error", text: tr("Demande arrêtée.") }]);
      } else {
        if (e instanceof ApiError && e.data?.error === "ai_disabled") void loadAiStatus(true);
        setMsgs((l) => [...l, { id: uid(), role: "error", text: errorMessage(e), retry: { text, images, heard: given?.heard } }]);
      }
    } finally {
      abort.current = null;
      setBusy(false);
    }
  };

  const onKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const toggleMic = () => {
    setNote("");
    speech.clearError();
    if (speech.listening) return speech.stop();
    base.current = input.trim();
    level.current = 0;
    setStage(true);
    speech.start();
  };

  const staged = stage && (speech.listening || speech.writing || busy);
  useEffect(() => {
    if (!speech.listening && !speech.writing && !busy) setStage(false);
  }, [speech.listening, speech.writing, busy]);
  /** Leave the voice screen. `keep`: go on in writing with what was heard. */
  const leaveStage = (keep: boolean) => {
    if (busy) abort.current?.abort();
    speech.cancel();
    setStage(false);
    setInput((t) => (keep ? t || said : base.current));
    window.setTimeout(() => (keep || !mobile) && taRef.current?.focus(), 0);
  };
  /** Take a message back to correct it. */
  const correct = (text: string) => {
    setInput(text);
    window.setTimeout(() => {
      taRef.current?.focus();
      taRef.current?.setSelectionRange(text.length, text.length);
    }, 0);
  };

  /* ---------------------------------------------------------------- CIN scan in the panel */

  const startScan = () => {
    setMsgs((l) => [...l.filter((m) => m.role !== "scan"), { id: uid(), role: "scan" }]);
  };

  const onScan = (scanId: string, o: ScanOutcome) => {
    const extra = [...(o.expired ? [tr("Attention : cette carte est expirée.")] : []), ...o.warnings].map((w) => `• ${w}`).join("\n");
    const f = openForm();
    let msg: Msg;
    if (f) {
      f.apply(o.fields, { confidence: o.confidence, images: o.images });
      msg = { id: uid(), role: "assistant", text: [tr("J’ai rempli la fiche ouverte avec la carte : vérifiez les champs surlignés, puis enregistrez."), extra].filter(Boolean).join("\n"), proposals: [{ id: "s1", type: "fill_form", form: "staff", data: o.fields, status: "done" }] };
    } else {
      msg = {
        id: uid(),
        role: "assistant",
        text: [tr("Voici les informations lues sur la carte. Complétez le poste si besoin, puis confirmez."), extra].filter(Boolean).join("\n"),
        proposals: [{ id: "s1", type: "create_staff", data: o.fields, warnings: o.expired ? ["cin_expired"] : [], images: o.images, status: "open" }],
      };
    }
    setMsgs((l) => l.map((m) => (m.id === scanId ? msg : m)));
  };

  const quick = (q: Quick) => {
    if (q.scan) return startScan();
    const t = tr(q.text || "");
    setInput(t);
    window.setTimeout(() => {
      const ta = taRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(t.length, t.length);
      }
    }, 0);
  };

  /* ---------------------------------------------------------------- keyboard: focus trap + Escape */

  const onPanelKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      if (attachMenu) {
        setAttachMenu(false);
        e.stopPropagation();
        return;
      }
      e.stopPropagation();
      if (staged) leaveStage(false);
      else onClose();
      return;
    }
    if (e.key !== "Tab" || !rootRef.current) return;
    const items = Array.from(rootRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="file"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter((el) => el.offsetParent !== null && (!staged || el.closest("[data-voice-stage]")));
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const turnOff = () => {
    setAssistantEnabled(false);
    fb.success(tr("Assistant désactivé. Réactivez-le dans Mon compte ou avec {key}.", { key: shortcutLabel() }));
  };

  const firstName = (user?.name || "").split(/\s+/)[0];
  const quicks = QUICK.filter((q) => (!q.scan || !!ai?.scan) && (q.need === "biz" ? canBiz : q.need === "staff" ? canStaff : !canBiz && !canStaff));
  const shortcuts = SHORTCUTS.filter((s) => (s.need === "biz" ? can("biz") : can("staff")));
  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

  return (
    <>
      {wide && <motion.div className="fixed inset-0 z-[109] bg-ink/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />}
      <motion.div
        ref={rootRef}
        data-assistant-panel
        role="dialog"
        tabIndex={-1}
        aria-modal={mobile || wide ? true : undefined}
        aria-labelledby="assistant-title"
        onKeyDown={onPanelKey}
        onDragOver={(e) => {
          if (!configured) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDragOver(false)}
        onDrop={onDrop}
        initial={mobile ? { y: "100%" } : wide ? { opacity: 0, y: 24, scale: 0.96 } : { opacity: 0, x: rtl ? -24 : 24, scale: 0.98 }}
        animate={mobile ? { y: 0 } : { opacity: 1, x: 0, y: 0, scale: 1 }}
        exit={mobile ? { y: "100%" } : wide ? { opacity: 0, y: 24, scale: 0.96 } : { opacity: 0, x: rtl ? -24 : 24, scale: 0.98 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className={cn(
          "fixed z-[110] flex flex-col overflow-hidden bg-canvas outline-none",
          mobile ? "psi-assistant-full inset-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]" : "border border-fg/[0.08] shadow-[0_24px_80px_-20px_rgba(0,0,0,0.35)]",
          !mobile && (wide ? "inset-4 m-auto max-h-[900px] max-w-[980px] rounded-3xl" : "bottom-3 end-3 top-3 w-[430px] max-w-[calc(100vw-24px)] rounded-2xl"),
        )}
      >
        {/* header */}
        <header className="flex shrink-0 items-center gap-2.5 border-b border-fg/[0.06] bg-surface px-3.5 py-3">
          <Orb size={36} mode={busy ? "thinking" : "idle"}>
            <Sparkles className="h-6 w-6" />
          </Orb>
          <div className="min-w-0 flex-1">
            <h2 id="assistant-title" className="truncate text-[15px] font-semibold leading-tight">
              {tr("Assistant IA")}
            </h2>
            <p className="flex items-center gap-1.5 truncate text-xs text-fg/50">
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", !configured ? "bg-fg/30" : busy ? "animate-pulse bg-amber-500" : "bg-emerald-500")} />
              {!configured ? tr("Non configuré") : busy ? tr("Réfléchit…") : photos ? tr("Prêt · texte, voix ou photo") : tr("Prêt · texte ou voix")}
            </p>
          </div>
          {msgs.length > 0 && <IconButton icon="refresh" label="Nouvelle conversation" onClick={() => (abort.current?.abort(), setMsgs([]), setNote(""), taRef.current?.focus())} />}
          {!mobile && !form && (
            <button type="button" onClick={() => setAssistantWide(!wide)} className="grid h-8 w-8 place-items-center rounded-lg text-fg/55 transition-colors hover:bg-fg/5 hover:text-fg" title={wide ? tr("Mettre sur le côté") : tr("Agrandir")} aria-label={wide ? tr("Mettre sur le côté") : tr("Agrandir")}>
              <AIcon name={wide ? "dock" : "grow"} className="h-4 w-4 rtl:-scale-x-100" />
            </button>
          )}
          <button type="button" onClick={turnOff} className="grid h-8 w-8 place-items-center rounded-lg text-fg/55 transition-colors hover:bg-fg/5 hover:text-fg" title={tr("Désactiver l’assistant")} aria-label={tr("Désactiver l’assistant")}>
            <AIcon name="power" className="h-4 w-4" />
          </button>
          <IconButton icon="x" label="Fermer" onClick={onClose} />
        </header>

        {/* conversation */}
        <div ref={listRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 py-4" role="log" aria-live="polite" aria-relevant="additions" aria-label={tr("Conversation avec l’assistant")}>
          {!configured ? (
            <NotConfigured admin={!!ai?.admin} shortcuts={shortcuts} onNavigate={afterNavigate} />
          ) : (
            <>
              {msgs.length === 0 && (
                <div className={cn("mx-auto flex min-h-full max-w-[680px] flex-col items-center justify-center pb-2 pt-3 text-center")}>
                  <button type="button" onClick={toggleMic} className="psi-rise rounded-full transition-transform hover:scale-105 active:scale-95" aria-label={tr("Appuyez et parlez")}>
                    <Orb size={wide ? 148 : 108}>
                      <AIcon name="mic" className={wide ? "h-12 w-12" : "h-10 w-10"} />
                    </Orb>
                  </button>
                  <p className="psi-rise mt-6 text-[13px] font-semibold text-brand-600 dark:text-red-400" style={{ animationDelay: "0.05s" }}>
                    {tr("Appuyez et parlez")}
                  </p>
                  <p className={cn("psi-rise psi-hello mt-1.5 pb-1 font-semibold leading-tight", wide ? "text-[34px]" : "text-[25px]")} style={{ animationDelay: "0.1s" }}>
                    {firstName ? tr("Bonjour {name}, que voulez-vous faire ?", { name: firstName }) : tr("Bonjour, que voulez-vous faire ?")}
                  </p>
                  <p className="psi-rise mt-1.5 max-w-md text-[13px] leading-relaxed text-fg/55" style={{ animationDelay: "0.15s" }}>
                    {tr("Parlez en darija, français, arabe ou anglais. Je prépare tout, vous vérifiez puis confirmez.")}
                  </p>
                  {canBiz && (
                    <div className="psi-rise mt-5 flex flex-wrap justify-center gap-2" style={{ animationDelay: "0.2s" }}>
                      {ASKS.filter((q) => can(q.need)).map(({ text: q }) => (
                        <button key={q} type="button" dir="rtl" lang="ar" onClick={() => void send({ text: q, images: [] })} className="rounded-full border border-brand/25 bg-brand/[0.05] px-3.5 py-2 text-[13.5px] font-medium text-brand-600 transition-colors hover:bg-brand/10 dark:text-red-300">
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className={cn("psi-rise mt-4 grid w-full gap-2", wide ? "grid-cols-4" : "grid-cols-2")} style={{ animationDelay: "0.25s" }}>
                    {quicks.map((q) => (
                      <button key={q.id} type="button" onClick={() => quick(q)} className="group flex items-center gap-2.5 rounded-2xl border border-fg/[0.08] bg-surface p-2.5 text-start text-[13px] font-medium leading-tight transition-colors hover:border-brand/30 hover:bg-brand/[0.03]">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-fg/[0.05] text-fg/60 group-hover:bg-brand/10 group-hover:text-brand">
                          <Icon name={q.icon} className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">{tr(q.label)}</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-4 max-w-lg text-[11.5px] leading-relaxed text-fg/45">
                    {tr("Rien n’est enregistré sans votre confirmation. L’IA peut se tromper : vérifiez toujours.")}
                    {ai?.record && ` ${tr("Votre demande passe par des services externes : Cloudflare (IA), et Google ou Apple pour la voix.")}`}
                  </p>
                </div>
              )}
              <div className={cn("space-y-3", wide && "mx-auto max-w-[680px]")}>
                {msgs.map((m, i) => (
                  <MessageView key={m.id} m={m} onRetry={(r) => void send(r)} onScan={(o) => onScan(m.id, o)} onCancelScan={() => setMsgs((l) => l.filter((x) => x.id !== m.id))} onProposal={(pid, patch) => updateProposal(m.id, pid, patch)} onNavigate={afterNavigate} last={i === msgs.length - 1 && !busy} onChoice={(text) => void send({ text, images: [] })} onCorrect={i >= msgs.length - 2 && !busy ? correct : undefined} onSayAgain={toggleMic} />
                ))}
                {busy && <Typing />}
              </div>
            </>
          )}
          {dragOver && (
            <div className="pointer-events-none absolute inset-2 grid place-items-center rounded-xl border-2 border-dashed border-brand/50 bg-brand/[0.04] text-sm font-medium text-brand-600 dark:text-red-400">
              {tr("Déposez la photo ici")}
            </div>
          )}
        </div>

        {/* composer */}
        {configured && (
          <div className="shrink-0 px-3 pb-3 pt-2">
            <div className={cn(wide && "mx-auto max-w-[704px]")}>
            {note && (
              <p className="mb-2 flex items-start gap-2 rounded-lg bg-amber-400/10 px-2.5 py-2 text-xs text-amber-800 dark:text-amber-300" role="status">
                <Icon name="alert" className="mt-px h-3.5 w-3.5 shrink-0" />
                <span className="flex-1">{tr(note)}</span>
                <button type="button" onClick={() => setNote("")} className="shrink-0 text-amber-800/70 hover:text-amber-900" aria-label={tr("Fermer")}>
                  <Icon name="x" className="h-3.5 w-3.5" />
                </button>
              </p>
            )}
            {imgs.length > 0 && (
              <div className="mb-2 flex gap-2">
                {imgs.map((im, i) => (
                  <div key={im.url} className="relative h-14 w-20 overflow-hidden rounded-lg border border-fg/10">
                    <img src={im.url} alt={tr("Photo {n}", { n: i + 1 })} className="h-full w-full object-cover" />
                    <button type="button" onClick={() => setImgs((l) => l.filter((_, j) => j !== i))} className="absolute end-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-ink/75 text-white" aria-label={tr("Retirer la photo")}>
                      <Icon name="x" className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className={cn("flex items-end gap-1.5 rounded-[26px] border border-fg/[0.12] bg-surface p-1.5 ps-3 shadow-sm transition-colors", "focus-within:border-brand/60 focus-within:shadow-[0_0_0_3px_rgba(237,33,35,0.08)]")}>
              {photos && <div className="relative">
                <button
                  type="button"
                  onClick={() => (touch ? setAttachMenu((v) => !v) : fileRef.current?.click())}
                  disabled={busy || imgs.length >= 2}
                  className="grid h-9 w-9 place-items-center rounded-xl text-fg/55 transition-colors hover:bg-fg/5 hover:text-fg disabled:opacity-40"
                  aria-label={tr("Joindre une photo")}
                  title={tr("Joindre une photo (CIN, document…)")}
                  aria-expanded={touch ? attachMenu : undefined}
                >
                  <AIcon name="paperclip" className="h-[18px] w-[18px]" />
                </button>
                {attachMenu && (
                  <div className="absolute bottom-11 start-0 z-10 w-48 overflow-hidden rounded-xl border border-fg/10 bg-surface py-1 shadow-xl">
                    <button type="button" onClick={() => camRef.current?.click()} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-start text-sm hover:bg-fg/5">
                      <AIcon name="camera" className="h-4 w-4 text-fg/55" />
                      {tr("Prendre une photo")}
                    </button>
                    <button type="button" onClick={() => fileRef.current?.click()} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-start text-sm hover:bg-fg/5">
                      <AIcon name="image" className="h-4 w-4 text-fg/55" />
                      {tr("Choisir une image")}
                    </button>
                  </div>
                )}
              </div>}
              <textarea
                ref={taRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKey}
                onPaste={onPaste}
                rows={1}
                dir="auto"
                placeholder={tr("Un devis, une facture, un client…")}
                aria-label={tr("Votre demande")}
                className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-1 py-2.5 text-[15px] leading-snug outline-none placeholder:text-fg/35"
              />
              <button
                type="button"
                onClick={toggleMic}
                disabled={busy || speech.writing}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand/10 text-brand-600 transition-colors hover:bg-brand/20 disabled:opacity-40 dark:text-red-400"
                aria-label={tr("Dicter")}
                title={tr("Dicter")}
              >
                <AIcon name="mic" className="h-5 w-5" />
              </button>
              {busy ? (
                <button key="stop" type="button" onClick={() => abort.current?.abort()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-fg text-surface" aria-label={tr("Arrêter")} title={tr("Arrêter")}>
                  <AIcon name="stop" className="h-4 w-4" />
                </button>
              ) : (
                <button key="send" type="button" onClick={() => void send()} disabled={!input.trim() && !imgs.length} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-white transition-colors hover:bg-brand-600 disabled:bg-fg/10 disabled:text-fg/35" aria-label={tr("Envoyer")} title={tr("Envoyer")}>
                  <AIcon name="send" className="h-[17px] w-[17px] rtl:-scale-x-100" />
                </button>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-3 px-1 text-[11px] text-fg/50">
              <label className="flex min-w-0 items-center gap-1.5">
                <AIcon name="mic" className="h-3.5 w-3.5 shrink-0" />
                <span className="shrink-0">{tr("Je parle en")}</span>
                <select
                  value={voice}
                  disabled={speech.listening || speech.writing}
                  onChange={(e) => {
                    const v = e.target.value as VoiceLang;
                    setVoice(v);
                    saveVoiceLang(v);
                  }}
                  className="min-w-0 cursor-pointer rounded-md bg-transparent py-1 font-semibold text-fg/75 outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                >
                  {VOICE_LANGS.map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {!mobile && <span className="truncate text-fg/40">{tr("Entrée : envoyer")}</span>}
            </div>
            </div>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => (void addFiles(e.target.files), (e.target.value = ""))} />
            <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (void addFiles(e.target.files), (e.target.value = ""))} />
          </div>
        )}
        {staged && <VoiceStage state={speech.listening ? "listening" : speech.writing ? "writing" : "thinking"} text={speech.listening ? input : speech.writing ? "" : said} level={level} big={wide} onDone={speech.stop} onCancel={() => leaveStage(false)} onType={() => leaveStage(true)} />}
      </motion.div>
    </>
  );
}

/* ------------------------------------------------------------------ pieces */

function Typing() {
  return (
    <div className="flex items-center gap-2.5 text-[13px] text-fg/55">
      <Orb size={28} mode="thinking" />
      <span>{tr("L’assistant prépare la réponse…")}</span>
    </div>
  );
}

/** Plain text with line breaks and "- " / "• " lists (no HTML). */
function RichText({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*([-•*]|\d+[.)])\s+/.test(l)))
          return (
            <ul key={i} className="my-1 list-disc space-y-0.5 ps-4">
              {lines.map((l, j) => (
                <li key={j}>{l.replace(/^\s*([-•*]|\d+[.)])\s+/, "").replace(/\*\*/g, "")}</li>
              ))}
            </ul>
          );
        return (
          <p key={i} className="whitespace-pre-wrap [&:not(:first-child)]:mt-2">
            {b.replace(/\*\*/g, "")}
          </p>
        );
      })}
    </>
  );
}

type MessageProps = {
  m: Msg;
  /** The newest message: its choices can be tapped. */
  last: boolean;
  onChoice: (text: string) => void;
  /** Given for the newest request: take it back to correct it. */
  onCorrect?: (text: string) => void;
  onSayAgain: () => void;
  onRetry: (r: Retry) => void;
  onScan: (o: ScanOutcome) => void;
  onCancelScan: () => void;
  onProposal: (pid: string, patch: Partial<Proposal>) => void;
  onNavigate: () => void;
};

function MessageView({ m, last, onChoice, onCorrect, onSayAgain, onRetry, onScan, onCancelScan, onProposal, onNavigate }: MessageProps) {
  if (m.role === "user") {
    const n = m.photos || 0;
    return (
      <div className="flex flex-col items-end gap-1.5 ps-10">
        {!!m.images?.length && (
          <div className="flex gap-1.5">
            {m.images.map((im) => (
              <img key={im.url} src={im.url} alt="" className="h-20 w-28 rounded-xl object-cover ring-1 ring-fg/10" />
            ))}
          </div>
        )}
        {n > 0 && !m.images?.length && (
          <span className="inline-flex items-center gap-1 text-[11px] text-fg/45">
            <AIcon name="image" className="h-3.5 w-3.5" />
            {n === 1 ? tr("1 photo") : tr("{n} photos", { n })}
          </span>
        )}
        <div className="max-w-full whitespace-pre-wrap break-words rounded-2xl rounded-se-md bg-fg px-3.5 py-2 text-[14px] leading-relaxed text-surface" dir="auto">
          {m.text}
        </div>
        {onCorrect && (
          <div className="flex gap-1 text-xs font-medium text-fg/60">
            {m.voice && (
              <button type="button" onClick={onSayAgain} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 hover:bg-fg/5 hover:text-fg">
                <AIcon name="mic" className="h-3.5 w-3.5" />
                {tr("Redire")}
              </button>
            )}
            <button type="button" onClick={() => onCorrect(m.text)} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 hover:bg-fg/5 hover:text-fg">
              <AIcon name="pencil" className="h-3.5 w-3.5" />
              {tr("Corriger")}
            </button>
          </div>
        )}
      </div>
    );
  }
  if (m.role === "error")
    return (
      <div className="flex items-start gap-2 rounded-xl border border-brand/20 bg-brand/[0.05] px-3 py-2.5 text-[13px] text-brand-600 dark:text-red-400" role="alert">
        <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="flex-1">{m.text}</span>
        {m.retry && (
          <button type="button" onClick={() => onRetry(m.retry!)} className="shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold hover:bg-brand/10">
            {tr("Réessayer")}
          </button>
        )}
      </div>
    );
  if (m.role === "scan")
    return (
      <div>
        <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
          <AIcon name="scan" className="h-4 w-4 text-brand" />
          {tr("Scanner une carte d’identité")}
        </p>
        <CinScanBox onDone={onScan} onCancel={onCancelScan} className="bg-surface" />
      </div>
    );
  return (
    <div className="psi-rise pe-4">
      {m.text && (
        <div className="rounded-2xl rounded-ss-md bg-surface px-3.5 py-2.5 text-[14px] leading-relaxed shadow-sm ring-1 ring-fg/[0.06]" dir="auto">
          <RichText text={m.text} />
        </div>
      )}
      {m.proposals?.map((p) => (
        <ProposalView key={p.id} p={p} onChange={(patch) => onProposal(p.id, patch)} onNavigate={onNavigate} />
      ))}
      {last && !!m.choices?.length && (
        <div className="mt-2 flex flex-col items-start gap-2">
          {m.choices.map((c) => (
            <button key={c} type="button" dir="auto" onClick={() => onChoice(c)} className="rounded-2xl border border-brand/25 bg-brand/[0.05] px-3.5 py-2 text-start text-[13.5px] font-medium text-brand-600 transition-colors hover:bg-brand/10 dark:text-red-300">
              {c}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function NotConfigured({ admin, shortcuts, onNavigate }: { admin: boolean; shortcuts: typeof SHORTCUTS; onNavigate: () => void }) {
  return (
    <div>
      <div className="rounded-xl border border-amber-500/25 bg-amber-400/[0.08] p-3.5">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Icon name="alert" className="h-4 w-4 text-amber-700 dark:text-amber-300" />
          {tr("L’assistant IA n’est pas encore configuré")}
        </p>
        {admin ? (
          <div className="mt-2 space-y-2 text-[13px] leading-relaxed text-fg/70">
            <p>{tr("L'IA gratuite n'est disponible que sur le site en ligne.")}</p>
            <Link to="/admin/account" onClick={onNavigate} className="inline-block font-semibold text-brand hover:underline">
              {tr("Vérifier l’IA et voir les étapes")}
            </Link>
          </div>
        ) : (
          <p className="mt-2 text-[13px] text-fg/70">{tr("Demandez à un administrateur de l’activer. En attendant, tout reste faisable à la main :")}</p>
        )}
      </div>
      {shortcuts.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-fg/45">{tr("Raccourcis")}</p>
          <div className="grid gap-1.5">
            {shortcuts.map((s) => (
              <Link key={s.to} to={s.to} onClick={onNavigate} className="flex items-center gap-3 rounded-xl border border-fg/[0.08] bg-surface px-3 py-2.5 text-sm font-medium hover:border-brand/30">
                <Icon name={s.icon} className="h-4 w-4 text-fg/55" />
                <span className="flex-1">{tr(s.label)}</span>
                <AIcon name="arrowEnd" className="h-4 w-4 text-fg/25" />
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
