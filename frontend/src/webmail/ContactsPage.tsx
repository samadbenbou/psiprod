import { useState } from "react";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { useSuite } from "../suite/session";
import { Avatar, Button, Field, IconButton, Input, Modal, Notice, PhoneField, Spinner, cardCls } from "../suite/ui";
import { errorText } from "./errors";
import { EMAIL_RE } from "./format";
import { useT } from "./strings";
import type { Contact, ContactList } from "./types";

const EMPTY = { name: "", email: "", phone: "", company: "", notes: "" };

export function ContactsPage({ data, query, onReload, onWrite }: { data: ContactList | null; query: string; onReload: () => void; onWrite: (email: string) => void }) {
  const t = useT();
  const [editing, setEditing] = useState<Partial<Contact> | null>(null);
  if (!data) return <div className="flex justify-center py-14"><Spinner /></div>;
  const q = query.trim().toLowerCase();
  const items = data.items.filter((c) => !q || `${c.name} ${c.email} ${c.company} ${c.phone}`.toLowerCase().includes(q));
  const suggestions = data.suggestions.filter((s) => !q || s.email.includes(q)).slice(0, 30);
  return (
    <div className="under-tabs under-tabs-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-24 lg:px-10">
      <div>
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-sm text-fg/65">{data.items.length === 1 ? t("1 contact") : t("{n} contacts", { n: data.items.length })}</p>
          <Button variant="primary" onClick={() => setEditing(EMPTY)}><I n="plus" />{t("Add contact")}</Button>
        </div>
        {items.length === 0 && <p className="rounded-2xl border border-dashed border-fg/[0.15] p-8 text-center text-sm text-fg/65">{t(q ? "No contacts match" : "Save the people you write to often, and find them while you type an address.")}</p>}
        <ul className={cn(items.length > 0 && cardCls)}>
          {items.map((c) => (
            <li key={c.id} className="flex items-center gap-3 border-b border-fg/[0.05] px-5 py-3 last:border-0">
              <Avatar email={c.email} className="h-9 w-9 text-sm" />
              <button type="button" onClick={() => setEditing(c)} className="min-w-0 flex-1 text-start">
                <span className="block truncate text-sm font-semibold">{c.name || c.email}{c.company && <span className="ms-2 font-normal text-fg/60">{c.company}</span>}</span>
                <span className="block truncate text-xs text-fg/60" dir="ltr">{[c.email, c.phone].filter(Boolean).join("  ·  ")}</span>
              </button>
              <IconButton icon="mail" label={t("Write to {email}", { email: c.email })} onClick={() => onWrite(c.email)} />
            </li>
          ))}
        </ul>
        {suggestions.length > 0 && (
          <>
            <h2 className="mb-3 mt-8 font-semibold">{t("From your messages")}</h2>
            <ul className={cardCls}>
              {suggestions.map((s) => (
                <li key={s.email} className="flex items-center gap-3 border-b border-fg/[0.05] px-5 py-2 last:border-0">
                  <Avatar email={s.email} className="h-8 w-8 text-xs" />
                  <span className="min-w-0 flex-1 truncate text-sm" dir="ltr">{s.email}</span>
                  <Button variant="ghost" onClick={() => setEditing({ ...EMPTY, email: s.email })}>{t("Add")}</Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {editing && <ContactModal contact={editing} onClose={() => setEditing(null)} onSaved={() => (setEditing(null), onReload())} />}
    </div>
  );
}

function ContactModal({ contact, onClose, onSaved }: { contact: Partial<Contact>; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const { call, toast } = useSuite();
  const [form, setForm] = useState({ ...EMPTY, ...contact });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (remove: boolean) => {
    setBusy(true);
    setError("");
    try {
      await call(`mail/contacts${contact.id ? `/${contact.id}` : ""}`, remove ? { method: "DELETE" } : { method: contact.id ? "PATCH" : "POST", json: form });
      toast(t(remove ? "Contact deleted" : "Contact saved"));
      onSaved();
    } catch (e) {
      setError(errorText(e, t));
      setBusy(false);
    }
  };
  return (
    <Modal
      title={t(contact.id ? "Edit contact" : "Add contact")}
      onClose={onClose}
      footer={
        <>
          {contact.id && <Button variant="danger" className="me-auto" disabled={busy} onClick={() => void submit(true)}>{t("Delete contact")}</Button>}
          <Button variant="primary" disabled={busy || !EMAIL_RE.test(form.email.trim())} onClick={() => void submit(false)}>{t("Save")}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {([["name", "Name"], ["email", "Email address"], ["phone", "Phone"], ["company", "Company"], ["notes", "Notes"]] as const).map(([k, label], i) => (
          <Field key={k} label={t(label)} htmlFor={k === "phone" ? "contact-phone" : undefined}>
            {k === "phone" ? (
              <PhoneField id="contact-phone" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} />
            ) : (
              <Input value={form[k]} autoFocus={i === 0} type={k === "email" ? "email" : "text"} dir={k === "email" ? "ltr" : "auto"} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            )}
          </Field>
        ))}
        {error && <Notice>{error}</Notice>}
      </div>
    </Modal>
  );
}
