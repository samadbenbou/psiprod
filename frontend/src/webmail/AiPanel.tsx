import { useState } from "react";
import { useSuite } from "../suite/session";
import { Button, Modal, Notice } from "../suite/ui";
import { errorText } from "./errors";
import { useT } from "./strings";
import type { EmailFull } from "./types";

/** "Ask AI": questions, a summary of the open message, or a reply to review before sending. */
export function AiPanel({ email, enabled, onUse, onClose }: { email: EmailFull | null; enabled: boolean; onUse: (text: string) => void; onClose: () => void }) {
  const t = useT();
  const { call } = useSuite();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<{ action: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: string) => {
    setBusy(true);
    setError("");
    try {
      const r = await call<{ text: string }>("mail/ai", { method: "POST", json: { action, message_id: email?.id, instructions: question } });
      setAnswer({ action, text: r.text });
    } catch (e) {
      setError(errorText(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t("Ask AI")} onClose={onClose}>
      {!enabled ? (
        <Notice tone="info">{t("The assistant is not configured yet. An administrator must add ANTHROPIC_API_KEY.")}</Notice>
      ) : (
        <div className="space-y-4">
          {email && <p className="truncate text-sm text-fg/65">{t("About: {subject}", { subject: email.subject || t("(no subject)") })}</p>}
          <textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={3} autoFocus maxLength={1000} aria-label={t("Your question")} placeholder={t(email ? "Ask about this message, or say what the reply should contain" : "Ask a question or describe a message to write")} className="w-full rounded-xl border border-fg/[0.14] bg-transparent p-3 text-sm outline-none focus:border-brand" />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={busy || !question.trim()} onClick={() => void run("ask")}>{t("Ask")}</Button>
            {email && <Button disabled={busy} onClick={() => void run("summarize")}>{t("Summarize")}</Button>}
            {email && <Button disabled={busy} onClick={() => void run("reply")}>{t("Draft a reply")}</Button>}
          </div>
          {busy && <p className="text-sm text-fg/65" role="status">{t("The assistant is writing…")}</p>}
          {error && <Notice>{error}</Notice>}
          {answer && !busy && (
            <div className="rounded-xl bg-fg/[0.05] p-4">
              <p className="whitespace-pre-wrap text-sm leading-relaxed" dir="auto">{answer.text}</p>
              {answer.action !== "summarize" && <Button className="mt-3" onClick={() => onUse(answer.text)}>{t(answer.action === "reply" ? "Use as reply" : "Use in a new message")}</Button>}
            </div>
          )}
          <p className="text-xs text-fg/55">{t("The open message is sent to the AI service only when you press a button. Nothing is e-mailed without you.")}</p>
        </div>
      )}
    </Modal>
  );
}
