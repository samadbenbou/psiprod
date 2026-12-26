import { useCallback, useEffect, useRef, useState } from "react";
import { blobToBase64 } from "../admin/assistant/image";
import { GRIP, useDragDown } from "../lib/drag-down";
import { useMove } from "../lib/motion";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { useSuite } from "../suite/session";
import { Button, IconButton, Notice, useDismiss } from "../suite/ui";
import { errorText } from "./errors";
import { EMAIL_RE, escapeHtml, formatBytes, splitList, textToHtml } from "./format";
import { MeetModal, type Meeting } from "./MeetModal";
import { RichEditor } from "./RichEditor";
import { isEmptyHtml, sanitizeHtml } from "./sanitize";
import { ScheduleModal } from "./ScheduleModal";
import { useT } from "./strings";
import type { ComposeDraft, ContactList, MailAttachment, Signature } from "./types";

const MAX = 5;
const MAX_FILES = 10;
const MAX_FILES_SIZE = 25_000_000;
/** Part of a file sent in one request. A multiple of 3, so that the parts join without padding. */
const PART = 2_700_000;
const okList = (s: string) => splitList(s).length <= MAX && splitList(s).every((a) => EMAIL_RE.test(a));

/** Text, then signature, then the quoted message. */
function withSignature(html: string, signature: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelector("[data-signature]")?.remove();
  if (signature) {
    const div = doc.createElement("div");
    div.dataset.signature = "1";
    div.innerHTML = sanitizeHtml(signature);
    const quote = doc.querySelector("[data-quote]");
    if (quote) quote.before(div);
    else doc.body.append(div);
  }
  return doc.body.innerHTML;
}

/** Adds the meeting at the end of the text, above the signature and the quoted message. */
function withMeeting(html: string, m: Meeting) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const div = doc.createElement("div");
  const url = escapeHtml(m.url);
  div.innerHTML = `<div><br></div><div><b>${escapeHtml(m.title)}</b></div><div>${escapeHtml(m.when)}</div><div>${m.url.includes("/meet.google.com/") ? "Google Meet" : "PSIPROD Meet"}: <a href="${url}">${url}</a></div><div><br></div>`;
  const next = doc.querySelector("[data-signature],[data-quote]");
  if (next) next.before(...div.childNodes);
  else doc.body.append(...div.childNodes);
  return doc.body.innerHTML;
}

export function Compose({ draft, contacts, signatures, aiEnabled, onClose, onChanged }: { draft: ComposeDraft; contacts: ContactList | null; signatures: Signature[]; aiEnabled: boolean; onClose: () => void; onChanged: () => void }) {
  const t = useT();
  const { call, toast } = useSuite();
  const [to, setTo] = useState(draft.to);
  const [cc, setCc] = useState(draft.cc);
  const [bcc, setBcc] = useState(draft.bcc);
  const [copies, setCopies] = useState(!!(draft.cc || draft.bcc));
  const [subject, setSubject] = useState(draft.subject);
  const preset = draft.signed ? undefined : signatures.find((s) => s.is_default);
  const [signature, setSignature] = useState(preset?.id ?? 0);
  const [body, setBody] = useState(() => ({ key: 0, html: preset ? withSignature(draft.html || "<div><br></div>", preset.html_content) : draft.html }));
  const html = useRef(body.html);
  const [hasBody, setHasBody] = useState(!isEmptyHtml(body.html));
  const [big, setBig] = useState(false);
  const [schedule, setSchedule] = useState(false);
  const [meet, setMeet] = useState(false);
  const meetings = useRef<Meeting[]>([]);
  const [ai, setAi] = useState<string | null>(null);
  const [busy, setBusy] = useState<"" | "send" | "ai">("");
  const [error, setError] = useState("");
  const [files, setFiles] = useState<MailAttachment[]>(draft.files ?? []);
  const [uploading, setUploading] = useState<{ key: number; name: string; done: number }[]>([]);
  const uploads = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<"" | "saving" | "saved">("");

  const id = useRef(draft.id);
  const dirty = useRef(false);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const done = useRef(false);
  const fields = useRef({ to, cc, bcc, subject });
  fields.current = { to, cc, bcc, subject };

  /** Saves run one after the other, so that a new message never creates two drafts. */
  const save = useCallback(() => {
    saving.current = saving.current.then(async () => {
      if (!dirty.current || done.current) return;
      dirty.current = false;
      setSaved("saving");
      try {
        const r = await call<{ id: number }>("mail/drafts", { method: "POST", json: { id: id.current, ...fields.current, html: html.current, in_reply_to: draft.inReplyTo } });
        id.current = r.id;
        setSaved("saved");
      } catch {
        dirty.current = true;
        setSaved("");
      }
    });
    return saving.current;
  }, [call, draft.inReplyTo]);

  const timer = useRef(0);
  const touch = useCallback(() => {
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), 2500);
  }, [save]);
  // Leaving the page (to the calendar, for example) keeps what was just written.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      void save();
    },
    [save],
  );

  const replaceBody = (next: string) => {
    html.current = next;
    setHasBody(!isEmptyHtml(next));
    setBody((b) => ({ key: b.key + 1, html: next }));
    touch();
  };

  // The default signature changed while this message was open (the PSIPROD one was just made): used when nothing is written yet.
  const first = useRef(preset?.id ?? 0);
  useEffect(() => {
    const made = signatures.find((s) => s.is_default);
    if (draft.signed || !made || made.id === first.current) return;
    first.current = made.id;
    if (html.current !== body.html) return;
    const next = withSignature(html.current || "<div><br></div>", made.html_content);
    html.current = next;
    setSignature(made.id);
    setHasBody(!isEmptyHtml(next));
    setBody((b) => ({ key: b.key + 1, html: next }));
  }, [signatures, body.html, draft.signed]);

  /** Meetings made here whose link is not in the message in the end are removed from the calendar. */
  const dropMeetings = (sent: string) => {
    for (const m of meetings.current) if (!sent.includes(m.url)) void call(`calendar/events/${m.id}`, { method: "DELETE" }).catch(() => {});
  };

  const close = async () => {
    window.clearTimeout(timer.current);
    if (dirty.current) {
      await save();
      if (dirty.current) return setError(t("The draft could not be saved. Check your connection before closing."));
      toast(t("Draft saved"));
    }
    onChanged();
    onClose();
  };
  const discard = async () => {
    window.clearTimeout(timer.current);
    await saving.current;
    done.current = true;
    if (id.current) await call("mail/messages/actions", { method: "POST", json: { ids: [id.current], action: "trash" } }).catch(() => {});
    dropMeetings("");
    onChanged();
    onClose();
  };

  /** The files go up as soon as they are chosen, one after the other, and stay in the draft. */
  const attach = async (list: FileList | null) => {
    const chosen = [...(list ?? [])].filter((f) => f.size);
    // An empty file, or one the phone cannot give (kept in the cloud, for example).
    setError(chosen.length < (list?.length ?? 0) ? t("This file could not be read.") : "");
    if (!chosen.length) return;
    const total = [...files, ...chosen.map((f) => ({ size_bytes: f.size }))].reduce((n, f) => n + f.size_bytes, 0);
    if (total > MAX_FILES_SIZE) return setError(t("The files are too large: 25 MB at most for one message."));
    if (files.length + chosen.length > MAX_FILES) return setError(t("Up to 10 files per message."));
    const waiting = chosen.map((f) => ({ key: ++uploads.current, name: f.name, done: 0 }));
    setUploading((u) => [...u, ...waiting]);
    try {
      dirty.current = true;
      await save();
      if (!id.current) throw new Error("draft");
      for (const [i, f] of chosen.entries()) {
        let made: MailAttachment | undefined;
        try {
          for (let at = 0; at < f.size; at += PART) {
            const data = await blobToBase64(f.slice(at, at + PART));
            made = (await call<{ file: MailAttachment }>(`mail/drafts/${id.current}/files`, { method: "POST", json: { name: f.name, mime: f.type, data, file: made?.id } })).file;
            setUploading((u) => u.map((x) => (x.key === waiting[i].key ? { ...x, done: Math.min(1, (at + PART) / f.size) } : x)));
          }
        } catch (e) {
          // Half a file is worth nothing.
          if (made) await call(`mail/drafts/${id.current}/files/${made.id}`, { method: "DELETE" }).catch(() => {});
          throw e;
        }
        if (made) setFiles((now) => [...now, made!]);
        setUploading((u) => u.filter((x) => x.key !== waiting[i].key));
      }
    } catch (e) {
      setError(e instanceof DOMException ? t("This file could not be read.") : errorText(e, t));
    }
    setUploading((u) => u.filter((x) => !waiting.some((w) => w.key === x.key)));
  };
  const detach = async (f: MailAttachment) => {
    setFiles((now) => now.filter((x) => x.id !== f.id));
    try {
      await call(`mail/drafts/${id.current}/files/${f.id}`, { method: "DELETE" });
    } catch (e) {
      setFiles((now) => [...now, f]);
      setError(errorText(e, t));
    }
  };
  const choose = (images: boolean) => {
    const input = picker.current;
    if (!input) return;
    input.accept = images ? "image/*" : "";
    input.click();
  };

  const valid = splitList(to).length > 0 && okList(to) && okList(cc) && okList(bcc) && !!subject.trim() && (hasBody || files.length > 0) && !uploading.length;
  const problem = !okList(to) || !okList(cc) || !okList(bcc) ? t("Use up to {n} valid addresses per field, separated by commas.", { n: MAX }) : "";

  const send = async (at?: Date) => {
    if (!valid || busy) return;
    setSchedule(false);
    setBusy("send");
    setError("");
    window.clearTimeout(timer.current);
    await saving.current;
    try {
      await call("mail/send", {
        method: "POST",
        json: { to: splitList(to).join(", "), cc: splitList(cc).join(", "), bcc: splitList(bcc).join(", "), subject: subject.trim(), html: html.current, in_reply_to: draft.inReplyTo, draft_id: id.current, scheduled_at: at?.toISOString() },
      });
      done.current = true;
      dropMeetings(html.current);
      toast(t(at ? "Message scheduled" : "Message sent"));
      onChanged();
      onClose();
    } catch (e) {
      setError(errorText(e, t));
      setBusy("");
    }
  };

  const askAi = async () => {
    const doc = new DOMParser().parseFromString(html.current, "text/html");
    const kept = [...doc.querySelectorAll("[data-signature],[data-quote]")];
    kept.forEach((n) => n.remove());
    doc.querySelectorAll("br").forEach((n) => n.replaceWith("\n"));
    doc.querySelectorAll("div,p,li").forEach((n) => n.append("\n"));
    const text = doc.body.textContent?.trim() || "";
    if (!text && !ai?.trim()) return;
    setBusy("ai");
    setError("");
    try {
      const r = await call<{ text: string }>("mail/ai", {
        method: "POST",
        json: text ? { action: "improve", text, instructions: ai } : { action: "ask", instructions: `Write only the body of an email, without subject line or signature. ${subject ? `Subject: ${subject}. ` : ""}${ai}` },
      });
      replaceBody(textToHtml(r.text) + kept.map((n) => n.outerHTML).join(""));
      setAi(null);
    } catch (e) {
      setError(errorText(e, t));
    } finally {
      setBusy("");
    }
  };

  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    touch();
  };

  const attachButtons = (cls: string) => (
    <>
      <IconButton icon="paperclip" label={t("Attach files")} onClick={() => choose(false)} disabled={busy === "send"} className={cls} />
      <IconButton icon="image" label={t("Attach photos")} onClick={() => choose(true)} disabled={busy === "send"} className={cls} />
    </>
  );

  const panel = useMove<HTMLDivElement>();
  useDragDown(panel, () => busy !== "send" && void close());
  return (
    <>
      <div ref={panel} data-move="up" data-fit="" role="dialog" aria-label={t("New message")} className={cn("fixed inset-0 z-40 flex flex-col border-fg/[0.14] bg-surface shadow-2xl sm:inset-auto sm:bottom-0 sm:end-6 sm:rounded-t-2xl sm:border", big ? "sm:h-[92dvh] sm:w-[min(960px,calc(100vw-3rem))]" : "sm:h-[min(640px,88dvh)] sm:w-[600px]")}>
        <header className={cn("flex h-12 shrink-0 items-center gap-1 border-b border-fg/[0.08] pe-2 ps-4", GRIP)}>
          <h2 className="flex-1 truncate text-sm font-semibold">{subject || t("New message")}</h2>
          <span className="me-2 text-xs text-fg/55" role="status">{saved && t(saved === "saving" ? "Saving…" : "Draft saved")}</span>
          {/* Phones: beside the title, as in the Gmail app. Computers: beside "Send". */}
          {attachButtons("sm:hidden")}
          <IconButton icon="columns" label={t(big ? "Smaller window" : "Larger window")} onClick={() => setBig(!big)} className="hidden sm:grid" />
          <IconButton icon="x" label={t("Save and close")} onClick={() => void close()} disabled={busy === "send"} />
        </header>

        <AddressField label={t("To")} value={to} onChange={edit(setTo)} contacts={contacts} autoFocus={!draft.to}>
          {!copies && (
            <button type="button" onClick={() => setCopies(true)} className="rounded px-2 py-1 text-xs font-medium text-fg/60 hover:text-fg">
              {t("Cc / Bcc")}
            </button>
          )}
        </AddressField>
        {copies && <AddressField label={t("Cc")} value={cc} onChange={edit(setCc)} contacts={contacts} />}
        {copies && <AddressField label={t("Bcc")} value={bcc} onChange={edit(setBcc)} contacts={contacts} />}
        <label className="flex shrink-0 items-center border-b border-fg/[0.08] px-4">
          <span className="w-16 shrink-0 text-xs text-fg/55">{t("Subject")}</span>
          <input value={subject} onChange={(e) => edit(setSubject)(e.target.value)} maxLength={500} dir="auto" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none" />
        </label>

        <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
          <RichEditor
            key={body.key}
            initial={body.html}
            label={t("Message")}
            placeholder={t("Write your message…")}
            onChange={(v) => {
              html.current = v;
              setHasBody(!isEmptyHtml(v));
              touch();
            }}
            className="flex-1"
          />
          {ai !== null && (
            <form onSubmit={(e) => (e.preventDefault(), void askAi())} className="flex gap-2">
              <input value={ai} onChange={(e) => setAi(e.target.value)} autoFocus placeholder={t("What should the assistant write or change?")} aria-label={t("Instructions")} className="h-10 min-w-0 flex-1 rounded-xl border border-fg/[0.14] bg-transparent px-3 text-sm outline-none focus:border-brand" />
              <Button type="submit" variant="primary" disabled={!!busy}>{t(busy === "ai" ? "Writing…" : "Write")}</Button>
            </form>
          )}
          {(files.length > 0 || uploading.length > 0) && (
            <ul aria-label={t("Attachments")} className="flex max-h-32 shrink-0 flex-wrap gap-2 overflow-y-auto">
              {files.map((f) => (
                <li key={f.id} className="flex h-10 max-w-full items-center gap-2 rounded-xl border border-fg/[0.14] ps-3 text-sm">
                  <I n={f.mime_type.startsWith("image/") ? "image" : "file"} className="h-4 w-4 shrink-0 text-brand-600" />
                  <a href={`/api/mail/attachments/${f.id}`} target="_blank" rel="noreferrer" className="min-w-0 max-w-48 truncate" dir="auto">{f.filename}</a>
                  <span className="shrink-0 text-xs text-fg/55" dir="ltr">{formatBytes(f.size_bytes)}</span>
                  <IconButton icon="x" label={t("Remove {name}", { name: f.filename })} onClick={() => void detach(f)} disabled={busy === "send"} />
                </li>
              ))}
              {uploading.map((f) => (
                <li key={f.key} role="status" className="relative flex h-10 max-w-full items-center gap-2 overflow-hidden rounded-xl border border-fg/[0.14] px-3 text-sm text-fg/65">
                  <I n="paperclip" className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 max-w-48 truncate" dir="auto">{f.name}</span>
                  <span className="shrink-0 text-xs" dir="ltr">{Math.round(f.done * 100)}%</span>
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-brand transition-transform rtl:origin-right" style={{ transform: `scaleX(${f.done})` }} />
                </li>
              ))}
            </ul>
          )}
          {(error || problem) && <Notice>{error || problem}</Notice>}
        </div>

        <input ref={picker} type="file" multiple hidden onChange={(e) => (void attach(e.target.files), (e.target.value = ""))} />
        <footer className="flex shrink-0 items-center gap-1 border-t border-fg/[0.08] p-3">
          <div className="flex">
            <Button variant="primary" className="rounded-e-none" disabled={!valid || !!busy} onClick={() => void send()}>
              <I n="send" className="h-4 w-4" />
              {t(busy === "send" ? "Sending…" : "Send")}
            </Button>
            <Button variant="primary" className="rounded-s-none border-s border-white/25 px-2.5" disabled={!valid || !!busy} onClick={() => setSchedule(true)} aria-label={t("Schedule send")} title={t("Schedule send")}>
              <I n="clock" className="h-4 w-4" />
            </Button>
          </div>
          {signatures.length > 0 && (
            <select
              aria-label={t("Signature")}
              value={signature}
              onChange={(e) => {
                const next = Number(e.target.value);
                setSignature(next);
                replaceBody(withSignature(html.current, signatures.find((s) => s.id === next)?.html_content ?? ""));
              }}
              className="ms-1 h-9 min-w-0 max-w-40 rounded-lg bg-surface px-2 text-sm text-fg/80 hover:bg-fg/[0.06]"
            >
              <option value={0}>{t("No signature")}</option>
              {signatures.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {attachButtons("max-sm:hidden")}
          <IconButton icon="video" label={t("Add a video meeting")} onClick={() => setMeet(true)} disabled={!!busy} />
          {aiEnabled && <IconButton icon="sparkles" label={t("Write with AI")} active={ai !== null} onClick={() => setAi(ai === null ? "" : null)} />}
          <IconButton icon="trash" label={t("Discard draft")} onClick={() => void discard()} disabled={busy === "send"} className="ms-auto" />
        </footer>
      </div>
      {meet && (
        <MeetModal
          subject={subject}
          onClose={() => setMeet(false)}
          onDone={(m) => {
            meetings.current.push(m);
            replaceBody(withMeeting(html.current, m));
            setMeet(false);
          }}
        />
      )}
      {schedule && <ScheduleModal onPick={(d) => void send(d)} onClose={() => setSchedule(false)} />}
    </>
  );
}

function AddressField({ label, value, onChange, contacts, autoFocus, children }: { label: string; value: string; onChange: (v: string) => void; contacts: ContactList | null; autoFocus?: boolean; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const last = value.split(/[,;]/).pop()?.trim().toLowerCase() || "";
  const known = splitList(value.toLowerCase());
  const people = [...(contacts?.items ?? []).map((c) => ({ name: c.name, email: c.email })), ...(contacts?.suggestions ?? []).map((s) => ({ name: "", email: s.email }))];
  const matches = open && last ? people.filter((p) => !known.includes(p.email) && (p.email.includes(last) || p.name.toLowerCase().includes(last))).slice(0, 6) : [];
  const pick = (email: string) => {
    onChange(`${[...value.split(/[,;]/).slice(0, -1).map((s) => s.trim()), email].join(", ")}, `);
    setOpen(false);
  };
  return (
    <div ref={ref} className="relative flex shrink-0 items-center border-b border-fg/[0.08] pe-2 ps-4">
      <label className="flex min-w-0 flex-1 items-center">
        <span className="w-16 shrink-0 text-xs text-fg/55">{label}</span>
        <input
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => {
            onChange(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!matches.length) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive((active + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(matches[active].email);
            }
          }}
          inputMode="email"
          autoCapitalize="none"
          autoComplete="off"
          dir="ltr"
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
      </label>
      {children}
      {matches.length > 0 && (
        <ul className="absolute inset-x-4 top-full z-10 rounded-xl border border-fg/10 bg-surface p-1 shadow-xl">
          {matches.map((p, i) => (
            <li key={p.email}>
              <button type="button" onClick={() => pick(p.email)} className={cn("flex w-full gap-2 rounded-lg px-3 py-2 text-start text-sm hover:bg-fg/[0.08]", i === active && "bg-fg/[0.08]")}>
                {p.name && <span className="font-medium">{p.name}</span>}
                <span className="truncate text-fg/65" dir="ltr">{p.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
