import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { initialsOf, Photo } from "../components/Photo";
import { cn } from "../lib/utils";
import { useLang } from "../suite/lang";
import { I } from "../suite/icons";
import { Button, IconButton, Input, Modal, Toggle, useDismiss } from "../suite/ui";
import { canShareScreen, type Devices } from "./devices";
import { mediaKey, type Engine } from "./engine";
import { MeetIcon } from "./icons";
import { clockOf, copy, meetLink } from "./lib";
import type { NotesProblem, Spoken } from "./notes";
import { DeviceSelects, SpokenSelect } from "./parts";
import { sounds } from "./sounds";
import { useT } from "./strings";
import type { ChatMessage, Person } from "./types";
import { useKeptBottom } from "./useKeptBottom";
import type { ScreenShare } from "./useScreen";

type Tile = { key: string; person: Person; kind: "video" | "screen" };
type Side = "chat" | "people" | null;

export const useEngine = (e: Engine) => useSyncExternalStore(e.subscribe, e.snapshot);

type Props = {
  engine: Engine;
  devices: Devices;
  screen: ScreenShare;
  code: string;
  spoken: Spoken;
  onSpoken: (v: Spoken) => void;
  notesProblem: NotesProblem | null;
  /** Last message of the top of the screen. */
  toast: string;
  say: (text: string) => void;
  leaving: boolean;
  onLeave: (all?: boolean) => void;
};

/** The meeting itself: always dark, whatever the theme. */
export function Room({ engine, devices, screen, code, spoken, onSpoken, notesProblem, toast, say, leaving, onLeave }: Props) {
  const t = useT();
  const s = useEngine(engine);
  const room = s.room!;
  const me = s.people.find((p) => p.id === s.id);
  const boss = s.role !== "guest";
  const call = room.kind === "call";
  const [side, setSide] = useState<Side>(null);
  const [menu, setMenu] = useState<"more" | "leave" | null>(null);
  const [captions, setCaptions] = useState(false);
  const [settings, setSettings] = useState(false);
  const [pinned, setPinned] = useState("");
  const [seen, setSeen] = useState(s.chat.length);
  const [copied, setCopied] = useState(false);
  const menuRef = useDismiss<HTMLDivElement>(!!menu, () => setMenu(null));
  engine.onMessage = (m) => {
    sounds.message();
    if (side !== "chat") say(`${m.name}: ${m.text.slice(0, 120)}`);
  };
  const unread = side === "chat" ? 0 : Math.max(0, s.chat.length - seen);
  useEffect(() => {
    if (side === "chat") setSeen(s.chat.length);
  }, [side, s.chat.length]);

  useEffect(() => {
    const html = document.documentElement;
    const was = html.classList.contains("admin-dark");
    html.classList.add("webmail-mode", "admin-dark");
    // The screen of the phone stays on.
    let lock: { release: () => Promise<void> } | null = null;
    const keep = () => {
      if (document.visibilityState === "visible") void (navigator as { wakeLock?: { request: (t: string) => Promise<typeof lock> } }).wakeLock?.request("screen").then((l) => (lock = l), () => {});
    };
    keep();
    document.addEventListener("visibilitychange", keep);
    return () => {
      if (!was) html.classList.remove("admin-dark");
      document.removeEventListener("visibilitychange", keep);
      void lock?.release();
    };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.key === "d") devices.toggleMic();
      else if (e.key === "e") devices.toggleCamera();
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });

  /* ------------------------------------------------------------ who goes where */
  const others = s.people.filter((p) => p.id !== s.id);
  const screens: Tile[] = others.filter((p) => p.on.screen && p.tracks.screen).map((person) => ({ key: mediaKey(person.id, "screen"), person, kind: "screen" }));
  const faces: Tile[] = [...others, ...(me ? [me] : [])].map((person) => ({ key: mediaKey(person.id, "video"), person, kind: "video" }));
  const stage = [...screens, ...faces].find((x) => x.key === pinned) ?? screens[0] ?? null;
  const alone = others.length === 0;
  /** Two people: the other one fills the screen, and this person is in a corner. */
  const pair = !stage && others.length === 1;
  const rest = stage ? [...screens, ...faces].filter((x) => x !== stage) : faces;

  const [box, size] = useSize<HTMLDivElement>();
  const phone = size.w < 640;
  const max = stage ? (phone ? 6 : 8) : phone ? 8 : 16;
  const shown = useMemo(() => {
    if (rest.length <= max) return rest;
    const list = rest.slice(0, max - 1);
    // Whoever speaks is always seen.
    const lead = rest.find((x) => x.person.id === s.lead && x.kind === "video");
    if (lead && !list.includes(lead)) list[list.length - 1] = lead;
    return list;
  }, [rest, max, s.lead]);
  const hidden = rest.length - shown.length;

  useEffect(() => {
    const big = new Set<string>();
    if (stage?.kind === "video") big.add(stage.person.id);
    else if (!stage && shown.length <= (phone ? 2 : 5)) shown.forEach((x) => big.add(x.person.id));
    else if (s.lead && !phone) big.add(s.lead);
    engine.want(big);
  });

  const stream = (x: Tile) => (x.person.id !== s.id ? engine.streams.get(x.key) : devices.camera ? local(devices.camera) : undefined);
  const tile = (x: Tile, className?: string, small?: boolean) => (
    <TileView
      key={x.key}
      tile={x}
      stream={stream(x)}
      self={x.person.id === s.id}
      mirror={x.person.id === s.id && devices.front}
      speaking={s.speaking.has(x.person.id)}
      pinned={pinned === x.key}
      onPin={() => setPinned(pinned === x.key ? "" : x.key)}
      small={small}
      className={className}
    />
  );

  /* ------------------------------------------------------------ buttons */
  const share = async () => {
    const url = meetLink(code);
    if (phone && navigator.share) return void navigator.share({ title: room.title || "PSIPROD Meet", url }).catch(() => {});
    if (await copy(url)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };
  const badge = s.waiting.length;
  const more: { icon: ReactNode; text: string; on?: boolean; phone?: boolean; do: () => void }[] = [
    { icon: <I n="users" />, text: `${t("People")} (${s.people.length})`, phone: true, do: () => setSide("people") },
    { icon: <MeetIcon n="hand" className="h-[18px] w-[18px]" />, text: t(me?.hand ? "Lower your hand" : "Raise your hand"), on: !!me?.hand, phone: true, do: () => engine.send({ t: "hand", up: !me?.hand }) },
    ...(devices.cameraOn && devices.cameras.length > 1 && phone ? [{ icon: <MeetIcon n="flip" className="h-[18px] w-[18px]" />, text: t("Turn the camera around"), phone: true, do: devices.flip }] : []),
    { icon: <I n="link" />, text: t(copied ? "Link copied" : "Share the link"), do: () => void share() },
    ...(room.notes ? [{ icon: <MeetIcon n="captions" className="h-[18px] w-[18px]" />, text: t(captions ? "Hide the captions" : "Show the captions"), on: captions, do: () => setCaptions(!captions) }] : []),
    ...(boss ? [{ icon: <MeetIcon n="notes" className="h-[18px] w-[18px]" />, text: t(room.notes ? "Stop writing the report" : "Write the report"), on: room.notes, do: () => engine.send({ t: "notes", on: !room.notes }) }] : []),
    { icon: <I n="settings" />, text: t("Settings"), do: () => setSettings(true) },
  ];
  const canEnd = !call && (s.role === "host" || (boss && !s.people.some((p) => p.role === "host")));
  const badgeDot = (n: number) => n > 0 && <span className="absolute -top-1 -end-1 grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-[11px] font-semibold text-white">{n}</span>;

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-[#0e0f11] text-fg" dir={useLang() === "ar" ? "rtl" : "ltr"}>
      <header className="flex shrink-0 items-center gap-2 px-4 pb-2 pt-[max(0.6rem,env(safe-area-inset-top))]">
        <p className="min-w-0 flex-1 truncate text-sm font-medium"><bdi>{room.title || "PSIPROD Meet"}</bdi></p>
        {room.notes && (
          <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-brand/20 px-2.5 py-1 text-xs font-medium text-[#ff8a8b]" title={t("What is said is written down to make the report of the meeting.")}>
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand" />
            {t("Report on")}
          </span>
        )}
        <Clock from={room.session} />
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="relative flex min-w-0 flex-1 flex-col px-2 sm:px-4">
          <Toasts>
            {s.again && <Toast><Dot />{t("The connection was lost. Reconnecting…")}</Toast>}
            {toast && <Toast>{toast}</Toast>}
            {notesProblem === "quota" && boss && <Toast>{t("The free AI is used up for today: what you say is no longer written down.")}</Toast>}
            {s.waiting.slice(0, 2).map((w) => (
              <Toast key={w.id}>
                <span className="min-w-0 flex-1"><b className="font-semibold" dir="auto">{w.name}</b> {t("wants to come in")}</span>
                <Button variant="ghost" className="h-8 px-3" onClick={() => engine.send({ t: "admit", id: w.id, yes: false })}>{t("Refuse")}</Button>
                <Button variant="primary" className="h-8 px-3" onClick={() => engine.send({ t: "admit", id: w.id, yes: true })}>{t("Admit")}</Button>
              </Toast>
            ))}
          </Toasts>

          <div ref={box} className={cn("relative flex min-h-0 flex-1 gap-2 sm:gap-3", phone ? "flex-col" : "flex-row")}>
            {stage ? (
              <>
                {tile(stage, "min-h-0 min-w-0 flex-1")}
                {shown.length > 0 && (
                  <div className={cn("flex shrink-0 gap-2", phone ? "h-24 overflow-x-auto" : "w-52 flex-col overflow-y-auto")}>
                    {shown.map((x) => tile(x, phone ? "h-full w-32 shrink-0" : "aspect-video w-full shrink-0", true))}
                    {hidden > 0 && <Others n={hidden} className={phone ? "h-full w-24 shrink-0" : "h-14 w-full shrink-0"} />}
                  </div>
                )}
              </>
            ) : pair ? (
              <>
                {tile(faces[0], "min-h-0 min-w-0 flex-1")}
                {faces[1] && tile(faces[1], cn("!absolute bottom-3 end-3 z-10 shadow-2xl ring-1 ring-white/10", phone ? "aspect-[3/4] w-24" : "aspect-video w-56"), true)}
              </>
            ) : alone && me ? (
              <div className="relative flex min-h-0 flex-1">
                {tile(faces[0], "min-h-0 min-w-0 flex-1")}
                <div className="pointer-events-none absolute inset-x-0 bottom-14 flex justify-center px-4">
                  <div className="pointer-events-auto w-full max-w-md rounded-2xl bg-black/75 p-4 text-center text-white backdrop-blur">
                    {call ? (
                      <p className="flex items-center justify-center gap-2 font-medium"><Dot />{t("Calling…")}</p>
                    ) : (
                      <>
                        <p className="font-medium">{t("You are the only one here")}</p>
                        {boss && (
                          <>
                            <p className="mt-1 text-sm text-white/70">{t("Send this link: people come in from their browser, without an account.")}</p>
                            <button type="button" onClick={() => void share()} className="mt-3 inline-flex max-w-full items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/20">
                              <span className="truncate" dir="ltr">{meetLink(code).replace("https://", "")}</span>
                              <I n={copied ? "check" : "copy"} className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <Grid size={size} n={shown.length + (hidden ? 1 : 0)}>
                {(style) => (
                  <>
                    {shown.map((x) => <div key={x.key} style={style} className="flex">{tile(x, "min-w-0 flex-1", shown.length > 6)}</div>)}
                    {hidden > 0 && <div style={style} className="flex"><Others n={hidden} className="flex-1" /></div>}
                  </>
                )}
              </Grid>
            )}
            {screen.on && (
              <div className="absolute start-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full bg-black/80 py-1.5 pe-1.5 ps-4 text-sm text-white shadow-xl rtl:translate-x-1/2">
                <span className="whitespace-nowrap">{t("You are sharing your screen")}</span>
                <Button variant="primary" className="h-8 rounded-full px-3" onClick={screen.stop}>{t("Stop")}</Button>
              </div>
            )}
            {captions && room.notes && <Captions lines={s.lines} />}
          </div>

          <footer className="relative flex shrink-0 items-center justify-center gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:gap-3">
            <Round label={t(devices.micOn ? "Turn off the microphone" : "Turn on the microphone")} off={!devices.micOn} problem={!!devices.problems.audio} onClick={() => devices.toggleMic()}>
              <MeetIcon n={devices.micOn ? "mic" : "micOff"} />
            </Round>
            <Round label={t(devices.cameraOn ? "Turn off the camera" : "Turn on the camera")} off={!devices.cameraOn} problem={!!devices.problems.video} onClick={devices.toggleCamera}>
              <MeetIcon n={devices.cameraOn ? "camera" : "cameraOff"} />
            </Round>
            {canShareScreen && (
              <Round label={t(screen.on ? "Stop sharing" : "Share your screen")} active={screen.on} onClick={() => (screen.on ? screen.stop() : void screen.start())}>
                <MeetIcon n="screen" />
              </Round>
            )}
            <Round className="hidden sm:grid" label={t(me?.hand ? "Lower your hand" : "Raise your hand")} active={!!me?.hand} onClick={() => engine.send({ t: "hand", up: !me?.hand })}>
              <MeetIcon n="hand" />
            </Round>
            <Round label={t("Messages")} active={side === "chat"} onClick={() => setSide(side === "chat" ? null : "chat")}>
              <I n="chat" className="h-[22px] w-[22px]" />
              {badgeDot(unread)}
            </Round>
            <Round className="hidden sm:grid" label={t("People")} active={side === "people"} onClick={() => setSide(side === "people" ? null : "people")}>
              <I n="users" className="h-[22px] w-[22px]" />
              {badge > 0 ? badgeDot(badge) : <span className="absolute -top-1 -end-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#3a3b42] px-1 text-[11px] text-white">{s.people.length}</span>}
            </Round>
            <Round label={t("More")} active={menu === "more"} onClick={() => setMenu(menu === "more" ? null : "more")}>
              <I n="more" className="h-[22px] w-[22px]" />
            </Round>
            <Round label={t("Leave")} hang back={!side} onClick={() => (canEnd && !alone ? setMenu(menu === "leave" ? null : "leave") : onLeave())}>
              <MeetIcon n="hangup" className="h-6 w-6" />
            </Round>
            {menu && (
              <div ref={menuRef} className="absolute bottom-full z-30 mb-1 w-72 max-w-[92vw] overflow-hidden rounded-2xl border border-fg/10 bg-surface p-1.5 shadow-2xl sm:end-[max(0px,calc(50%-18rem))]" role="menu">
                {(menu === "leave" ? [
                  { icon: <I n="logout" />, text: t("Leave the meeting"), do: () => onLeave() },
                  { icon: <MeetIcon n="hangup" className="h-[18px] w-[18px]" />, text: t("End it for everybody"), do: () => onLeave(true) },
                ] as typeof more : more).map((x) => (
                  <button key={x.text} type="button" role="menuitem" onClick={() => { x.do(); if (!x.text.startsWith(t("Share the link"))) setMenu(null); }} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start text-sm hover:bg-brand/10", x.phone && "sm:hidden", x.on && "text-[#ff8a8b]")}>
                    {x.icon}
                    <span className="min-w-0 flex-1">{x.text}</span>
                  </button>
                ))}
              </div>
            )}
          </footer>
        </main>

        {side && (
          <aside className="fixed inset-0 z-40 flex flex-col bg-surface pt-[env(safe-area-inset-top)] sm:static sm:z-auto sm:mb-3 sm:me-3 sm:w-[340px] sm:shrink-0 sm:rounded-2xl sm:border sm:border-fg/[0.07] sm:pt-0">
            <div className="flex shrink-0 items-center justify-between border-b border-fg/[0.07] py-2.5 pe-3 ps-4">
              <h2 className="font-semibold">{t(side === "chat" ? "Messages" : "People")}</h2>
              <IconButton icon="x" label={t("Close")} data-back="" onClick={() => setSide(null)} />
            </div>
            {side === "chat" ? <Chat messages={s.chat} me={s.id} person={me?.person || s.id} onSend={(text) => engine.send({ t: "chat", text })} /> : <People engine={engine} onShare={() => void share()} copied={copied} />}
          </aside>
        )}
      </div>

      <Sounds engine={engine} speaker={devices.picked.speaker} />
      {settings && (
        <Modal title={t("Settings")} onClose={() => setSettings(false)}>
          <div className="space-y-4">
            <DeviceSelects devices={devices} />
            {room.notes && <SpokenSelect value={spoken} onChange={onSpoken} />}
          </div>
        </Modal>
      )}
      {leaving && <div className="absolute inset-0 z-[110] grid place-items-center bg-[#0e0f11]/90 text-sm text-fg/70">{t("Leaving…")}</div>}
    </div>
  );
}

/* ---------------------------------------------------------------- pieces */

/** One stream for a track: a new one at each drawing would make the picture blink. */
const locals = new WeakMap<MediaStreamTrack, MediaStream>();
export function local(track: MediaStreamTrack) {
  let s = locals.get(track);
  if (!s) locals.set(track, (s = new MediaStream([track])));
  return s;
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useLayoutEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, size] as const;
}

/** The number of columns that gives the largest pictures. */
function Grid({ size, n, children }: { size: { w: number; h: number }; n: number; children: (style: { width: number; height: number }) => ReactNode }) {
  const gap = size.w < 640 ? 8 : 12;
  let best = { width: 0, height: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const w = (size.w - gap * (cols - 1)) / cols;
    const h = (size.h - gap * (rows - 1)) / rows;
    // Tiles go from the square to 16:9, to fill the screen of a phone too.
    const width = Math.min(w, (h * 16) / 9);
    const height = Math.min(h, size.w < 640 ? width * 1.15 : (width * 3) / 4);
    if (width * height > best.width * best.height) best = { width: Math.floor(width), height: Math.floor(height) };
  }
  return <div className="flex min-h-0 flex-1 flex-wrap content-center items-center justify-center" style={{ gap }}>{children(best)}</div>;
}

export function Video({ stream, mirror, screen, className }: { stream: MediaStream; mirror?: boolean; screen?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [whole, setWhole] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.srcObject = stream;
    void v.play().catch(() => {});
  }, [stream]);
  // A standing phone in a lying frame, or the reverse: the whole picture, not its middle.
  const fit = useCallback(() => {
    const v = ref.current;
    if (v?.videoWidth) setWhole(v.videoWidth / v.videoHeight < 1 && v.clientWidth / v.clientHeight > 1.1);
  }, []);
  useEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(fit);
    o.observe(ref.current);
    return () => o.disconnect();
  }, [fit]);
  return <video ref={ref} autoPlay playsInline muted onResize={fit} onLoadedMetadata={fit} className={cn("absolute inset-0 h-full w-full", screen || whole ? "object-contain" : "object-cover", mirror && "-scale-x-100", className)} />;
}

export function Face({ name, photo, className }: { name: string; photo: string; className?: string }) {
  return (
    <Photo
      src={photo}
      className={cn("rounded-full object-cover", className)}
      fallback={<span className={cn("grid place-items-center rounded-full bg-[#c8161a] font-semibold text-white", className)}>{initialsOf(name) || "?"}</span>}
    />
  );
}

function TileView({ tile, stream, self, mirror, speaking, pinned, onPin, small, className }: { tile: Tile; stream?: MediaStream; self: boolean; mirror: boolean; speaking: boolean; pinned: boolean; onPin: () => void; small?: boolean; className?: string }) {
  const t = useT();
  const { person, kind } = tile;
  const screen = kind === "screen";
  const visible = stream && (screen || person.on.video || self);
  return (
    <div className={cn("group relative overflow-hidden rounded-xl bg-[#1d1e22] sm:rounded-2xl", className)} data-tile={person.name} onDoubleClick={onPin}>
      {visible ? <Video stream={stream} mirror={mirror} screen={screen} className={screen ? "bg-black" : undefined} /> : (
        <div className="absolute inset-0 grid place-items-center">
          <Face name={person.name} photo={person.photo} className={small ? "h-11 w-11 text-base" : "h-24 w-24 text-3xl"} />
        </div>
      )}
      {!screen && <span className={cn("pointer-events-none absolute inset-0 rounded-[inherit] border-[3px] transition-colors", speaking && person.on.audio ? "border-brand" : "border-transparent")} />}
      <div className="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex items-center gap-1 sm:inset-x-2 sm:bottom-2">
        <span className="flex min-w-0 items-center gap-1.5 rounded-md bg-black/60 px-2 py-1 text-xs text-white">
          {!screen && !person.on.audio && <MeetIcon n="micOff" className="h-3.5 w-3.5 text-[#ff8a8b]" />}
          <span className="truncate" dir="auto">{self ? t("You") : screen ? t("Screen of {name}", { name: person.name }) : person.name}</span>
        </span>
        {!!person.hand && !screen && <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#f2a600] text-black"><MeetIcon n="hand" className="h-3.5 w-3.5" /></span>}
      </div>
      <button type="button" onClick={onPin} aria-label={t(pinned ? "Unpin" : "Pin")} title={t(pinned ? "Unpin" : "Pin")} className={cn("absolute end-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white transition-opacity focus-visible:opacity-100 group-hover:opacity-100", pinned ? "opacity-100" : "opacity-0 touch:hidden")}>
        <MeetIcon n="pin" className="h-4 w-4" />
      </button>
    </div>
  );
}

const Others = ({ n, className }: { n: number; className?: string }) => <div className={cn("grid place-items-center rounded-2xl bg-[#1d1e22] text-lg font-semibold", className)}>+{n}</div>;

function Round({ label, off, active, hang, problem, back, className, children, onClick }: { label: string; off?: boolean; active?: boolean; hang?: boolean; problem?: boolean; /** The back button of an Android phone presses it. */ back?: boolean; className?: string; children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      data-back={back ? "" : undefined}
      onClick={onClick}
      className={cn(
        "relative h-12 shrink-0 place-items-center rounded-full transition-colors",
        !className?.includes("hidden") && "grid",
        hang ? "w-16 bg-brand text-white hover:bg-brand-600" : "w-12",
        !hang && (off ? "bg-white text-ink hover:bg-white/85" : active ? "bg-brand/25 text-[#ff8a8b] hover:bg-brand/35" : "bg-[#26272c] text-white hover:bg-[#34353b]"),
        className,
      )}
    >
      {children}
      {problem && <span className="absolute -top-1 -end-1 grid h-5 w-5 place-items-center rounded-full bg-[#f2a600] text-xs font-bold text-black">!</span>}
    </button>
  );
}

const Dot = () => <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-brand" />;
const Toasts = ({ children }: { children: ReactNode }) => <div role="status" className="pointer-events-none absolute inset-x-3 top-1 z-30 flex flex-col items-center gap-2">{children}</div>;
const Toast = ({ children }: { children: ReactNode }) => <div className="pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-xl border border-fg/10 bg-surface px-3 py-2.5 text-sm shadow-xl">{children}</div>;

function Clock({ from }: { from: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const s = Math.max(0, Math.floor((now - from) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return <span className="shrink-0 text-sm tabular-nums text-fg/60" dir="ltr">{s >= 3600 ? `${Math.floor(s / 3600)}:` : ""}{two(Math.floor(s / 60) % 60)}:{two(s % 60)}</span>;
}

function Captions({ lines }: { lines: { n: number; name: string; text: string }[] }) {
  const [now, setNow] = useState(0);
  const last = lines[lines.length - 1]?.n ?? 0;
  useEffect(() => {
    setNow(last);
    const timer = window.setTimeout(() => setNow(0), 7000);
    return () => window.clearTimeout(timer);
  }, [last]);
  const shown = now ? lines.slice(-2) : [];
  if (!shown.length) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-12 z-20 flex justify-center px-4">
      <div className="max-w-2xl space-y-1 rounded-xl bg-black/80 px-4 py-2.5 text-white">
        {shown.map((l) => <p key={l.n} dir="auto" className="text-[15px] leading-snug"><b className="font-semibold text-[#ff8a8b]">{l.name}</b> {l.text}</p>)}
      </div>
    </div>
  );
}

/** The voices. When the browser refuses to play before a touch, it is asked for. */
function Sounds({ engine, speaker }: { engine: Engine; speaker: string }) {
  const t = useT();
  const [blocked, setBlocked] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const sounds = [...engine.streams].filter(([key]) => /:(audio|screenAudio)$/.test(key));
  return (
    <div ref={box}>
      {sounds.map(([key, stream]) => <Sound key={key} stream={stream} speaker={speaker} onBlocked={() => setBlocked(true)} />)}
      {blocked && (
        <button
          type="button"
          className="fixed inset-0 z-[90] grid place-items-center bg-black/70 text-white"
          onClick={() => {
            box.current?.querySelectorAll("audio").forEach((a) => void a.play().catch(() => {}));
            setBlocked(false);
          }}
        >
          <span className="flex items-center gap-2 rounded-full bg-brand px-5 py-3 font-medium"><I n="volume" />{t("Tap to hear the others")}</span>
        </button>
      )}
    </div>
  );
}
function Sound({ stream, speaker, onBlocked }: { stream: MediaStream; speaker: string; onBlocked: () => void }) {
  const ref = useRef<HTMLAudioElement>(null);
  const cb = useRef(onBlocked);
  cb.current = onBlocked;
  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    a.srcObject = stream;
    a.play().catch((e: Error) => e.name === "NotAllowedError" && cb.current());
  }, [stream]);
  useEffect(() => {
    const a = ref.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    // The chosen loudspeaker may be unplugged: the usual one then.
    if (speaker) void a?.setSinkId?.(speaker).catch(() => {});
    else void a?.setSinkId?.("").catch(() => {});
  }, [speaker]);
  return <audio ref={ref} autoPlay />;
}

/** Addresses in the text can be opened. */
const linked = (text: string) =>
  text.split(/(https?:\/\/[^\s<>"]+)/g).map((x, i) => (i % 2 ? <a key={i} href={x} target="_blank" rel="noopener noreferrer" className="break-all underline">{x}</a> : x));

function Chat({ messages, me, person, onSend }: { messages: ChatMessage[]; me: string; person: string; onSend: (text: string) => void }) {
  const t = useT();
  const lang = useLang();
  const [text, setText] = useState("");
  const list = useKeptBottom<HTMLDivElement>(messages.length);
  const send = () => {
    if (!text.trim()) return;
    onSend(text.trim());
    setText("");
  };
  return (
    <>
      <div ref={list} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {!messages.length && <p className="pt-6 text-center text-sm text-fg/50">{t("Everybody in the meeting sees the messages. They are also kept in the report.")}</p>}
        {messages.map((m, i) => {
          const mine = m.sender ? m.sender === me : m.from === person;
          const same = i > 0 && messages[i - 1].from === m.from && m.at - messages[i - 1].at < 120_000;
          return (
            <div key={m.id} className={cn("flex flex-col", mine ? "items-end" : "items-start", same && "!mt-1")}>
              {!same && <p className="mb-1 text-xs text-fg/50">{!mine && <b className="font-medium text-fg/80" dir="auto">{m.name}</b>} {clockOf(m.at, lang)}</p>}
              <p dir="auto" className={cn("max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-[14.5px]", mine ? "bg-brand-600 text-white" : "bg-fg/[0.08]")}>{linked(m.text)}</p>
            </div>
          );
        })}
      </div>
      <form className="flex shrink-0 items-center gap-2 border-t border-fg/[0.07] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Write a message")} aria-label={t("Write a message")} maxLength={2000} dir="auto" autoComplete="off" className="rounded-full px-4 !text-base sm:!text-sm" />
        <button type="submit" aria-label={t("Send")} disabled={!text.trim()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-white disabled:opacity-40"><I n="send" /></button>
      </form>
    </>
  );
}

function People({ engine, onShare, copied }: { engine: Engine; onShare: () => void; copied: boolean }) {
  const t = useT();
  const s = useEngine(engine);
  const boss = s.role !== "guest";
  const people = [...s.people].sort((a, b) => (a.hand && b.hand ? a.hand - b.hand : (b.hand ? 1 : 0) - (a.hand ? 1 : 0)) || a.joined - b.joined);
  const row = "flex items-center gap-3 py-2";
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <Button className="mb-4 w-full" onClick={onShare}><I n={copied ? "check" : "link"} />{t(copied ? "Link copied" : "Share the link")}</Button>
      {s.waiting.length > 0 && (
        <section className="mb-4 rounded-xl border border-brand/30 p-3">
          <h3 className="text-xs font-semibold uppercase text-fg/60">{t("Waiting to come in")}</h3>
          {s.waiting.map((w) => (
            <div key={w.id} className={row}>
              <span className="min-w-0 flex-1 truncate text-sm font-medium" dir="auto">{w.name}</span>
              <Button variant="ghost" className="h-8 px-2.5" onClick={() => engine.send({ t: "admit", id: w.id, yes: false })}>{t("Refuse")}</Button>
              <Button variant="primary" className="h-8 px-2.5" onClick={() => engine.send({ t: "admit", id: w.id, yes: true })}>{t("Admit")}</Button>
            </div>
          ))}
        </section>
      )}
      {people.map((p) => (
        <div key={p.id} className={row}>
          <Face name={p.name} photo={p.photo} className="h-9 w-9 shrink-0 text-sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium" dir="auto">{p.name}{p.id === s.id && <span className="font-normal text-fg/50"> ({t("You")})</span>}</p>
            <p className="text-xs text-fg/50">{t(p.role === "host" ? "Organiser" : p.role === "team" ? "PSIPROD team" : "Guest")}</p>
          </div>
          {!!p.hand && <MeetIcon n="hand" className="h-4 w-4 text-[#f2a600]" />}
          {boss && p.id !== s.id && p.on.audio ? (
            <button type="button" title={t("Mute")} aria-label={`${t("Mute")} ${p.name}`} onClick={() => engine.send({ t: "mute", id: p.id })} className="grid h-8 w-8 place-items-center rounded-full hover:bg-brand/10"><MeetIcon n="mic" className="h-4 w-4" /></button>
          ) : (
            <span className="grid h-8 w-8 place-items-center"><MeetIcon n={p.on.audio ? "mic" : "micOff"} className={cn("h-4 w-4", !p.on.audio && "text-fg/40")} /></span>
          )}
          {boss && p.role === "guest" && <IconButton icon="x" label={t("Remove from the meeting")} className="h-8 w-8" onClick={() => engine.send({ t: "remove", id: p.id })} />}
        </div>
      ))}
      {boss && s.room?.kind === "meeting" && (
        <label className="mt-4 flex items-center gap-3 border-t border-fg/[0.07] pt-4 text-sm">
          <span className="min-w-0 flex-1">{t("Guests wait until they are admitted")}</span>
          <Toggle checked={s.room.lobby} label={t("Guests wait until they are admitted")} onChange={(on) => engine.send({ t: "lobby", on })} />
        </label>
      )}
    </div>
  );
}
