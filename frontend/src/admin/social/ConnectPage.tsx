/** Where the network sends the person back after the consent page: the accounts found, to choose from. */
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { socialLabel } from "../../components/Icons";
import { api } from "../../lib/api";
import { Button, Card, Empty, Loading, PageHeader, errorMessage, useFeedback } from "../ui";
import { tr } from "../i18n";
import { AccountPicture, CONNECTING, type Account } from "./shared";

export default function ConnectPage() {
  const fb = useFeedback();
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const [found, setFound] = useState<Account[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const asked = useRef(false);
  const done = () => navigate("/admin/social?tab=accounts", { replace: true });

  useEffect(() => {
    if (asked.current) return; // the code works once
    asked.current = true;
    const kept = sessionStorage.getItem(CONNECTING);
    sessionStorage.removeItem(CONNECTING);
    api<{ accounts: Account[] }>("admin/social/connect/finish", { method: "POST", json: { code: sp.get("code") ?? "", state: sp.get("state") ?? kept ?? "" } }).then(
      ({ accounts }) => {
        const fresh = accounts.filter((a) => a.is_new);
        if (!fresh.length) {
          fb.success("Comptes connectés");
          return done();
        }
        setFound(accounts);
        // One account: nothing to choose. Several: they may belong to clients, so none is taken by surprise.
        if (fresh.length === 1) setPicked(new Set([fresh[0].id]));
      },
      (e) => setError(errorMessage(e)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (id: number) =>
    setPicked((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const save = async () => {
    setSaving(true);
    try {
      await api("admin/social/accounts", { method: "PUT", json: { keep: [...picked] } });
      fb.success("Comptes ajoutés");
      done();
    } catch (e) {
      fb.error(e);
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Connecter des comptes" />
      {error ? (
        <Empty icon="alert" title="La connexion n’a pas abouti" text={error} action={<Button onClick={done}>{tr("Retour aux comptes")}</Button>} />
      ) : !found ? (
        <Loading label="Connexion au réseau…" />
      ) : (
        <Card title="Quels comptes utiliser dans PSIPROD ?" description="L’équipe marketing pourra publier sur les comptes cochés. Les autres sont oubliés." className="max-w-2xl">
          <ul className="space-y-1">
            {found.map((a) => (
              <li key={a.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-brand/10">
                  <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand" checked={!a.is_new || picked.has(a.id)} disabled={!a.is_new} onChange={() => toggle(a.id)} />
                  <AccountPicture account={a} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{a.name}</span>
                    <span className="block truncate text-xs text-fg/50">
                      {socialLabel(a.network)}
                      {a.handle && ` · @${a.handle}`}
                      {!a.is_new && ` · ${tr("déjà connecté")}`}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={done}>
              {tr("Annuler")}
            </Button>
            <Button variant="primary" loading={saving} disabled={!picked.size} onClick={() => void save()}>
              {tr("Connecter")}
            </Button>
          </div>
        </Card>
      )}
    </>
  );
}
