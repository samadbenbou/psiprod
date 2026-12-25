/** Follow-ups: who to call or write to, late ones first. */
import { useState } from "react";
import { api } from "../../lib/api";
import { today } from "../biz/calc";
import { Tabs, Toolbar } from "../biz/components";
import { useAdmin } from "../context";
import { tr } from "../i18n";
import { Button, Empty, Loading, PageHeader, useFeedback, useLoad } from "../ui";
import { TaskRow } from "./Timeline";
import { FollowupModal } from "./forms";
import { OwnerSelect, useMeta } from "./shared";
import type { Activity } from "./types";

export default function FollowupsPage() {
  const fb = useFeedback();
  const { user } = useAdmin();
  const meta = useMeta();
  const [tab, setTab] = useState<"todo" | "done">("todo");
  const { data, reload } = useLoad<{ items: Activity[] }>(`admin/crm/tasks${tab === "done" ? "?done=1" : ""}`);
  const [owner, setOwner] = useState("");
  const [form, setForm] = useState<Activity | "new" | null>(null);
  if (!data || !meta) return <Loading />;

  const act = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      if (done) fb.success(done);
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const remove = async (a: Activity) => {
    if (await fb.confirm({ title: "Supprimer cette relance ?", text: "Cette action est définitive.", confirmLabel: "Supprimer", danger: true })) await act(() => api(`admin/crm/activities/${a.id}`, { method: "DELETE" }), "Relance supprimée.");
  };
  // One for the whole team is also everybody's.
  const items = data.items.filter((a) => !owner || (owner === "0" ? !a.assignee_id : !a.assignee_id || a.assignee_id === Number(owner)));
  const day = today();
  const groups =
    tab === "done"
      ? [{ title: "Terminées", list: items }]
      : [
          { title: "En retard", list: items.filter((a) => (a.due_on ?? day) < day) },
          { title: "Aujourd’hui", list: items.filter((a) => a.due_on === day) },
          { title: "À venir", list: items.filter((a) => (a.due_on ?? "") > day) },
        ];
  return (
    <div>
      <PageHeader
        title="Relances"
        description="Les personnes à rappeler ou à recontacter. La cloche vous prévient le jour venu, quand l’admin est ouvert."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setForm("new")}>
            {tr("Nouvelle relance")}
          </Button>
        }
      />
      <Toolbar>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "todo", label: "À faire" },
            { id: "done", label: "Terminées" },
          ]}
        />
        <OwnerSelect meta={meta} me={user?.id} value={owner} onChange={setOwner} className="sm:ms-auto" />
      </Toolbar>
      {!items.length ? (
        <Empty icon="bell" title={tab === "done" ? "Aucune relance terminée" : "Aucune relance prévue"} text={tab === "done" ? undefined : "Ajoutez une relance sur un contact ou une affaire pour ne rien oublier."} />
      ) : (
        <div className="max-w-3xl space-y-6">
          {groups
            .filter((g) => g.list.length)
            .map((g) => (
              <section key={g.title}>
                <h2 className="mb-2 text-sm font-semibold">
                  {tr(g.title)} <span className="font-normal text-fg/45">{g.list.length}</span>
                </h2>
                <ul className="space-y-2">
                  {g.list.map((a) => (
                    <TaskRow key={a.id} task={a} about onDone={() => void act(() => api(`admin/crm/activities/${a.id}`, { method: "PATCH", json: { done: !a.done_at } }), a.done_at ? undefined : "Relance terminée.")} onEdit={() => setForm(a)} onDelete={() => void remove(a)} />
                  ))}
                </ul>
              </section>
            ))}
        </div>
      )}
      {form && (
        <FollowupModal
          meta={meta}
          task={form === "new" ? undefined : form}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            void reload();
          }}
        />
      )}
    </div>
  );
}
