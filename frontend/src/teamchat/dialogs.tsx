import { useState } from "react";
import { tr } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Button, Field, Input, Modal, SearchInput, Textarea, Toggle, useFeedback } from "../admin/ui";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { Face, RoomIcon, isMe, otherOf, personOf, roomName } from "./people";
import type { Person, Room, Team } from "./types";

const PersonLine = ({ p, note }: { p: Person; note?: string }) => (
  <>
    <Face name={p.name} photo={p.photo} online={p.online} size={36} />
    <span className="min-w-0 flex-1 text-start">
      <bdi className="block truncate text-[15px] font-medium">{p.name}</bdi>
      <span className="block truncate text-xs text-fg/55">{note ?? p.email}</span>
    </span>
  </>
);
const line = "flex w-full items-center gap-3 rounded-xl px-2 py-2 hover:bg-fg/[0.05]";

/** Colleagues, to choose one or several. */
function Picker({ people, chosen, onPick }: { people: Person[]; chosen?: string[]; onPick: (p: Person) => void }) {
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
const toggled = (list: string[], key: string) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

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

/** What a room is, who is in it, and its notifications. */
export function RoomInfo({ team, room, onClose, onChanged, onLeft, onPerson }: { team: Team; room: Room; onClose: () => void; onChanged: () => Promise<unknown>; onLeft: () => void; onPerson: (key: string) => void }) {
  const fb = useFeedback();
  const [name, setName] = useState(room.name);
  const [about, setAbout] = useState(room.about);
  const [adding, setAdding] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const direct = room.kind === "direct";
  const members = room.kind === "public" ? team.people : room.members.map((k) => personOf(team, k)).filter((p) => !!p);
  const change = async (json: unknown) => {
    setBusy(true);
    try {
      await api(`team-chat/rooms/${room.id}`, { method: "PATCH", json });
      await onChanged();
      return true;
    } catch (e) {
      fb.error(e);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const other = direct ? personOf(team, otherOf(team, room)) : undefined;
  const edited = name !== room.name || about !== room.about;
  return (
    <Modal open onClose={onClose} title={tr("Détails")} size="sm">
      <div className="flex items-center gap-4">
        <RoomIcon team={team} room={room} size={56} />
        <div className="min-w-0">
          <bdi className="block truncate text-lg font-bold">{roomName(team, room)}</bdi>
          <p className="truncate text-sm text-fg/60">{direct ? other?.email : room.kind === "private" ? tr("Canal privé") : tr("Ouvert à toute l'équipe")}</p>
        </div>
      </div>
      <div className="mt-5 space-y-5">
        <Toggle checked={!room.muted} onChange={(on) => void change({ muted: !on })} label={tr("Notifications")} hint={tr("Coupées, vous êtes prévenu seulement quand on vous mentionne.")} />
        {!direct && room.mine && (
          <div className="space-y-3">
            {room.name !== "general" && (
              <Field label={tr("Nom du canal")} htmlFor="room-name">
                <Input id="room-name" value={name} maxLength={60} dir="auto" onChange={(e) => setName(e.target.value)} />
              </Field>
            )}
            <Field label={tr("Sujet (facultatif)")} htmlFor="room-about">
              <Textarea id="room-about" rows={2} value={about} maxLength={200} dir="auto" onChange={(e) => setAbout(e.target.value)} />
            </Field>
            {edited && (
              <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={() => void change({ name, about })}>
                {tr("Enregistrer")}
              </Button>
            )}
          </div>
        )}
        {!direct && (
          <section>
            <div className="mb-1 flex items-center justify-between">
              <h4 className="text-sm font-semibold">{tr("{n} membres", { n: members.length })}</h4>
              {room.kind === "private" && !adding && (
                <Button size="sm" icon="plus" onClick={() => setAdding([])}>{tr("Ajouter")}</Button>
              )}
            </div>
            {adding ? (
              <>
                <Picker people={team.people.filter((p) => !p.keys.some((k) => room.members.includes(k)))} chosen={adding} onPick={(p) => setAdding((l) => toggled(l ?? [], p.key))} />
                <div className="mt-2 flex gap-2">
                  <Button variant="primary" loading={busy} disabled={!adding.length} onClick={() => void change({ add: adding }).then((ok) => ok && setAdding(null))}>{tr("Ajouter")}</Button>
                  <Button onClick={() => setAdding(null)}>{tr("Annuler")}</Button>
                </div>
              </>
            ) : (
              <ul className="max-h-80 overflow-y-auto">
                {members.map((p) => {
                  const me = isMe(team, p.key);
                  return (
                    <li key={p.key} className="flex items-center gap-1">
                      <button type="button" disabled={me} onClick={() => onPerson(p.key)} className={line}>
                        <PersonLine p={p} note={me ? tr("Vous") : undefined} />
                      </button>
                      {room.kind === "private" && room.mine && !me && (
                        <button type="button" disabled={busy} aria-label={tr("Retirer {name}", { name: p.name })} title={tr("Retirer {name}", { name: p.name })} onClick={() => void change({ remove: p.key })} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-fg/55 hover:bg-brand/10">
                          <Icon name="x" className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
        {!direct && room.name !== "general" && (
          <div className="flex flex-wrap gap-2 border-t border-fg/[0.07] pt-4">
            {room.kind === "private" && (
              <Button
                icon="logout"
                onClick={() =>
                  void fb.confirm({ title: "Quitter ce canal ?", text: "Un membre devra vous y ajouter pour revenir.", confirmLabel: "Quitter", danger: true }).then(async (ok) => {
                    if (!ok) return;
                    await api(`team-chat/rooms/${room.id}`, { method: "PATCH", json: { remove: team.me } }).then(onLeft, fb.error);
                  })
                }
              >
                {tr("Quitter")}
              </Button>
            )}
            {room.mine && (
              <Button
                variant="danger"
                icon="trash"
                onClick={() =>
                  void fb.confirm({ title: "Supprimer ce canal ?", text: "Ses messages et ses fichiers sont supprimés pour toute l'équipe. C'est définitif.", confirmLabel: "Supprimer", danger: true }).then(async (ok) => {
                    if (!ok) return;
                    await api(`team-chat/rooms/${room.id}`, { method: "DELETE" }).then(onLeft, fb.error);
                  })
                }
              >
                {tr("Supprimer le canal")}
              </Button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
