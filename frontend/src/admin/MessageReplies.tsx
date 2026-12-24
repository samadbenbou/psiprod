import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { Button, Textarea, errorText, formatDate, useFeedback, useLoad } from "./ui";
import { tr } from "./i18n";
import type { Message } from "./pages";

type Replies = { from: string | null; items: { id: number; mine: boolean; text: string; created_at: string }[] };

/** Answers being written, kept while another message is opened. */
const drafts = new Map<number, string>();

/** The e-mails exchanged about a contact message, and the answer sent to the client from contact@psiprod.com. */
export function MessageReplies({ message, onSent }: { message: Message; onSent: () => void }) {
  const fb = useFeedback();
  const path = `admin/messages/${message.id}/replies`;
  const { data, setData } = useLoad<Replies>(path);
  const [text, setText] = useState(() => drafts.get(message.id) ?? "");
  const [writing, setWriting] = useState(!!text);
  const [sending, setSending] = useState(false);
  const field = useRef<HTMLDivElement>(null);

  const write = (s: string) => {
    setText(s);
    if (s.trim()) drafts.set(message.id, s);
    else drafts.delete(message.id);
  };
  useEffect(() => {
    if (!writing || text) return;
    field.current?.querySelector("textarea")?.focus({ preventScroll: true });
    field.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writing]);

  const send = async () => {
    setSending(true);
    try {
      setData(await api<Replies>(path, { method: "POST", json: { text: text.trim() } }));
      write("");
      setWriting(false);
      onSent();
      fb.success(tr("Answer sent by e-mail to {email}", { email: message.email }));
    } catch (e) {
      fb.error(e);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {!!data?.items.length && (
        <ul className="mt-8 space-y-3">
          {data.items.map((m) => (
            <li key={m.id} className={cn("rounded-xl p-4 text-sm", m.mine ? "ms-6 bg-brand/[0.07]" : "me-6 bg-fg/[0.04]")}>
              <p className="flex flex-wrap justify-between gap-x-3 text-xs text-fg/50">
                <span className="font-semibold text-fg/75"><bdi>{m.mine ? data.from : message.name}</bdi></span>
                {formatDate(m.created_at)}
              </p>
              <p dir="auto" className="mt-1.5 leading-relaxed break-words whitespace-pre-line">
                {m.text}
              </p>
            </li>
          ))}
        </ul>
      )}
      {writing && (
        <div ref={field} className="mt-8 scroll-mb-24">
          <p className="mb-2 text-[13px] text-fg/55">
            {tr("From")} <bdi className="font-medium text-fg/80">{data?.from ?? "contact@psiprod.com"}</bdi> · {tr("To")} <bdi className="font-medium text-fg/80">{message.email}</bdi>
          </p>
          <Textarea rows={7} dir="auto" value={text} maxLength={10000} onChange={(e) => write(e.target.value)} placeholder={tr("Answer to the client…")} aria-label={tr("Answer to the client…")} />
          {data?.from === null && <p className="mt-2 text-[13px] text-brand">{errorText("no_contact_mailbox")}</p>}
        </div>
      )}
      <div className={cn("flex flex-wrap gap-2", writing ? "mt-3" : "mt-8")}>
        {writing ? (
          <>
            <Button variant="primary" icon="reply" loading={sending} disabled={!text.trim() || data?.from === null} onClick={() => void send()}>
              {tr("Send")}
            </Button>
            <Button
              disabled={sending}
              onClick={async () => {
                if (text.trim() && !(await fb.confirm({ title: "Discard this answer?", text: "It has not been sent.", confirmLabel: "Discard" }))) return;
                write("");
                setWriting(false);
              }}
            >
              {tr("Cancel")}
            </Button>
          </>
        ) : (
          <Button variant="primary" icon="reply" onClick={() => setWriting(true)}>
            {tr("Reply by e-mail")}
          </Button>
        )}
        {message.phone && !writing && (
          <a href={`https://wa.me/${message.phone.replace(/[^\d]/g, "")}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 px-4 text-sm font-medium hover:bg-fg/[0.03]">
            {tr("WhatsApp")}
          </a>
        )}
      </div>
    </>
  );
}
