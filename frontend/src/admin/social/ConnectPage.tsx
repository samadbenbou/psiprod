/** Where the network sends the person back after the consent page: the accounts found, to choose from. */
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { Button, Card, Empty, Loading, PageHeader, errorMessage, useFeedback } from "../ui";
import { tr } from "../i18n";
import { CHOOSE_TEXT, CHOOSE_TITLE, ChooseAccounts } from "./ChooseAccounts";
import { CONNECTING, type Account } from "./shared";

export default function ConnectPage() {
  const fb = useFeedback();
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const [found, setFound] = useState<Account[] | null>(null);
  const [error, setError] = useState("");
  const [way, setWay] = useState("");
  const asked = useRef(false);
  /** `again`: the network to sign in to once more, with another account. */
  const done = (again = "") => navigate(`/admin/social?tab=accounts${again && `&connect=${again}`}`, { replace: true });

  useEffect(() => {
    if (asked.current) return; // the code works once
    asked.current = true;
    const kept = sessionStorage.getItem(CONNECTING);
    sessionStorage.removeItem(CONNECTING);
    api<{ accounts: Account[]; again: string }>("admin/social/connect/finish", { method: "POST", json: { code: sp.get("code") ?? "", state: sp.get("state") ?? kept ?? "" } }).then(
      ({ accounts, again }) => {
        if (!accounts.some((a) => a.is_new)) {
          fb.success("Comptes connectés");
          return done();
        }
        setWay(again);
        setFound(accounts);
      },
      (e) => setError(errorMessage(e)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <PageHeader title="Connecter des comptes" />
      {error ? (
        <Empty icon="alert" title="La connexion n’a pas abouti" text={error} action={<Button onClick={() => done()}>{tr("Retour aux comptes")}</Button>} />
      ) : !found ? (
        <Loading label="Connexion au réseau…" />
      ) : (
        <Card title={CHOOSE_TITLE} description={CHOOSE_TEXT} className="max-w-2xl">
          <ChooseAccounts found={found} onDone={() => done()} onNone={(again) => done(again ? way || found[0].network : "")} />
        </Card>
      )}
    </>
  );
}
