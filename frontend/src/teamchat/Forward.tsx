import { useState } from "react";
import { tr, trn } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Button, Modal, SearchInput, useFeedback } from "../admin/ui";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { Face, RoomIcon, isMe, otherOf, personOf, roomName, titleOf } from "./people";
import type { Message, Team } from "./types";

/** Same limit as api/_lib/team-chat.js. */
const MAX = 10;

/** Sends messages to other conversations, one or several at once: the latest first, then everybody else. */
export function Forward({ team, items, onClose, onDone }: { team: Team; items: Message[]; onClose: () => void; /** The conversation, when there is only one. */ onDone: (room?: number) => void }) {
  const fb = useFeedback();
  const [q, setQ] = useState("");
  const [to, setTo] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const known = new Set(team.rooms.filter((r) => r.kind === "direct" && !r.gone).map((r) => personOf(team, otherOf(team, r))?.key));
  const all = [
    ...team.rooms.filter((r) => !r.gone).sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0)).map((r) => ({ id: `r${r.id}`, name: roomName(team, r), note: r.kind === "direct" ? "" : tr(r.kind === "private" ? "Canal privé" : "Ouvert à toute l'équipe"), icon: <RoomIcon team={team} room={r} size={42} /> })),
    ...team.people.filter((p) => !isMe(team, p.key) && !known.has(p.key)).map((p) => ({ id: `p${p.key}`, name: p.name, note: titleOf(p) || p.email, icon: <Face name={p.name} photo={p.photo} online={p.online} size={42} /> })),
  ].filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase()));

  const send = async () => {
    setBusy(true);
    try {
      const pick = (sign: string) => to.filter((x) => x[0] === sign).map((x) => x.slice(1));
      const { rooms } = await api<{ rooms: number[] }>("team-chat/forward", { method: "POST", json: { ids: items.map((m) => m.id), rooms: pick("r").map(Number), people: pick("p") } });
      fb.success(tr("Message transféré"));
      onDone(rooms.length === 1 ? rooms[0] : undefined);
    } catch (e) {
      fb.error(e);
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={trn(items.length, "Transférer {n} message", "Transférer {n} messages")}
      size="sm"
      footer={
        <Button variant="primary" loading={busy} disabled={!to.length} onClick={() => void send()}>
          {to.length ? tr("Envoyer à {n}", { n: to.length }) : tr("Envoyer")}
        </Button>
      }
    >
      <SearchInput value={q} onChange={setQ} className="mb-2" />
      <ul className="h-[46dvh] overflow-y-auto lg:h-80">
        {all.map((x) => {
          const on = to.includes(x.id);
          return (
            <li key={x.id}>
              <button type="button" aria-pressed={on} disabled={!on && to.length >= MAX} onClick={() => setTo((l) => (on ? l.filter((k) => k !== x.id) : [...l, x.id]))} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start hover:bg-fg/[0.05] disabled:opacity-50">
                {x.icon}
                <span className="min-w-0 flex-1">
                  <bdi className="block truncate text-[15px] font-medium">{x.name}</bdi>
                  {x.note && <span className="block truncate text-xs text-fg/60">{x.note}</span>}
                </span>
                <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full", on ? "bg-brand text-white" : "border-2 border-fg/25")}>{on && <Icon name="check" className="h-3.5 w-3.5" />}</span>
              </button>
            </li>
          );
        })}
        {!all.length && <li className="py-8 text-center text-sm text-fg/60">{tr("Aucun résultat.")}</li>}
      </ul>
    </Modal>
  );
}
