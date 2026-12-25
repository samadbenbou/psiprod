/** The accounts found by a sign-in: none is used before the person ticks it, since the browser may have been open on a personal one. */
import { useState } from "react";
import { socialLabel } from "../../components/Icons";
import { api } from "../../lib/api";
import { tr } from "../i18n";
import { Button, useFeedback } from "../ui";
import { AccountPicture, type Account } from "./shared";

export const CHOOSE_TITLE = "Quels comptes utiliser dans PSIPROD ?";
export const CHOOSE_TEXT = "Cochez les bons comptes : l’équipe marketing pourra y publier. Les autres ne sont pas connectés.";

/** Signs out of the accounts that were found but not kept. */
export const keepAccounts = (keep: number[]) => api("admin/social/accounts", { method: "PUT", json: { keep } });

/** `onDone`: accounts were added. `onNone`: none was, and `again` says that the person wants to sign in with another one. */
export function ChooseAccounts({ found, onDone, onNone }: { found: Account[]; onDone: () => void; onNone: (again: boolean) => void }) {
  const fb = useFeedback();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState("");
  const toggle = (id: number) =>
    setPicked((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const save = async (keep: number[], then: () => void, button: string) => {
    setSaving(button);
    try {
      await keepAccounts(keep);
      if (keep.length) fb.success("Comptes ajoutés");
      then();
    } catch (e) {
      fb.error(e);
      setSaving("");
    }
  };
  return (
    <>
      <ul className="space-y-1">
        {found.map((a) => (
          <li key={a.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-brand/10">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand" checked={!a.is_new || picked.has(a.id)} disabled={!a.is_new} onChange={() => toggle(a.id)} />
              <AccountPicture account={a} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold"><bdi>{a.name}</bdi></span>
                <span className="block truncate text-xs text-fg/50">
                  {socialLabel(a.network)}
                  {a.handle && <> · <bdi>@{a.handle}</bdi></>}
                  {!a.is_new && ` · ${tr("déjà connecté")} (${a.client_name})`}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" disabled={!!saving} onClick={() => void save([], () => onNone(true), "again")} className="mt-3 px-2 py-1 text-start text-sm font-medium text-brand hover:underline disabled:opacity-50">
        {tr("Ce n’est pas le bon compte ? En choisir un autre")}
      </button>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" disabled={!!saving} onClick={() => void save([], () => onNone(false), "none")}>
          {tr("Annuler")}
        </Button>
        <Button variant="primary" loading={saving === "keep"} disabled={!picked.size || !!saving} onClick={() => void save([...picked], onDone, "keep")}>
          {tr("Connecter")}
        </Button>
      </div>
    </>
  );
}
