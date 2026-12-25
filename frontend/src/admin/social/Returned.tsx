/** The browser opened beside the phone or Mac app comes back here from the network: the answer goes to the app, nobody signs in. */
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { tr } from "../i18n";
import { Icon, Spinner, errorMessage } from "../ui";

/** Whether this address is such a return. */
export const isReturned = () => window.location.pathname === "/admin/social/connect" && (new URLSearchParams(window.location.search).get("state") ?? "").startsWith("app.");

export default function Returned() {
  const [state, setState] = useState<"" | "done" | { error: string }>("");
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const q = new URLSearchParams(window.location.search);
    api("social/answer", { method: "POST", json: { state: q.get("state"), code: q.get("code") ?? "" } }).then(
      () => setState("done"),
      (e) => setState({ error: errorMessage(e) }),
    );
  }, []);
  return (
    <main className="grid min-h-screen place-items-center p-6 text-center">
      {!state ? (
        <Spinner className="h-6 w-6" />
      ) : (
        <div className="max-w-sm">
          <Icon name={state === "done" ? "check" : "alert"} className="mx-auto h-10 w-10 text-brand" />
          <h1 className="mt-4 text-xl font-bold">{tr(state === "done" ? "Revenez dans l’application PSIPROD" : "La connexion n’a pas abouti")}</h1>
          <p className="mt-2 text-sm text-fg/60">{state === "done" ? tr("Fermez cette page : vos comptes vous attendent dans l’application, pour confirmer lesquels utiliser.") : state.error}</p>
        </div>
      )}
    </main>
  );
}
