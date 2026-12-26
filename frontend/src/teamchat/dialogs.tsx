import { useState } from "react";
import { tr } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Button, Field, Input, Modal, SearchInput, Toggle, useFeedback } from "../admin/ui";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { Face, isMe, titleOf } from "./people";
import type { Person, Team } from "./types";

const PersonLine = ({ p, note }: { p: Person; note?: string }) => (
  <>
    <Face name={p.name} photo={p.photo} online={p.online} size={36} />
    <span className="min-w-0 flex-1 text-start">
      <bdi className="block truncate text-[15px] font-medium">{p.name}</bdi>
      <span className="block truncate text-xs text-fg/55">{note ?? (titleOf(p) || p.email)}</span>
    </span>
  </>
);
const line = "flex w-full items-center gap-3 rounded-xl px-2 py-2 hover:bg-fg/[0.05]";

/** Colleagues, to choose one or several. */
export function Picker({ people, chosen, onPick }: { people: Person[]; chosen?: string[]; onPick: (p: Person) => void }) {
  const [q, setQ] = useState("");
  const list = people.filter((p) => `${p.name} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      {people.length > 6 && <SearchInput value={q} onChange={setQ} className="mb-2" />}
      <ul className="max-h-72 overflow-y-auto">
        {list.map((p) => (
          <li key={p.key}>
            <button type="button" aria-pressed={chosen?.includes(p.key)} onClick={() => onPick(p)} className={line}>
              <PersonLine p={p} />
              {chosen && <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full", chosen.includes(p.key) ? "bg-brand text-white" : "border-2 border-fg/25")}>{chosen.includes(p.key) && <Icon name="check" className="h-3.5 w-3.5" />}</span>}
            </button>
          </li>
        ))}
        {!list.length && <li className="py-6 text-center text-sm text-fg/60">{tr("Aucun résultat.")}</li>}
      </ul>
    </>
  );
}
export const toggled = (list: string[], key: string) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

export function NewMessage({ team, onClose, onPerson, onChannel }: { team: Team; onClose: () => void; onPerson: (key: string) => void; onChannel: () => void }) {
  return (
    <Modal open onClose={onClose} title={tr("Nouveau message")} size="sm">
      <button type="button" onClick={onChannel} className={cn(line, "mb-1")}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-white">
          <Icon name="hash" className="h-4 w-4" />
        </span>
        <span className="text-[15px] font-medium">{tr("Nouveau canal")}</span>
      </button>
      <Picker people={team.people.filter((p) => !isMe(team, p.key))} onPick={(p) => onPerson(p.key)} />
    </Modal>
  );
}

export function NewChannel({ team, onClose, onMade }: { team: Team; onClose: () => void; onMade: (id: number) => void }) {
  const fb = useFeedback();
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [closed, setClosed] = useState(false);
  const [people, setPeople] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      onMade((await api<{ id: number }>("team-chat/rooms", { method: "POST", json: { name, about, private: closed, people } })).id);
    } catch (e) {
      fb.error((e as Error).message === "name_taken" ? new Error("Un canal porte déjà ce nom.") : e);
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={tr("Nouveau canal")}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{tr("Annuler")}</Button>
          <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={() => void save()}>{tr("Créer")}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={tr("Nom du canal")} htmlFor="channel-name">
          <Input id="channel-name" autoFocus value={name} maxLength={60} dir="auto" placeholder={tr("ex. tournages")} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={tr("Sujet (facultatif)")} htmlFor="channel-about">
          <Input id="channel-about" value={about} maxLength={200} dir="auto" onChange={(e) => setAbout(e.target.value)} />
        </Field>
        <Toggle checked={closed} onChange={setClosed} label={tr("Canal privé")} hint={tr("Seules les personnes choisies le voient.")} />
        {closed && <Picker people={team.people.filter((p) => !isMe(team, p.key))} chosen={people} onPick={(p) => setPeople((l) => toggled(l, p.key))} />}
      </div>
    </Modal>
  );
}
