import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { PublicFrame, visitorLang } from "../calendar/PublicFrame";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/utils";
import { LangProvider } from "../suite/lang";
import { I } from "../suite/icons";
import { Button, cardCls, Field, Input, Notice, Spinner } from "../suite/ui";
import { useDevices, type Devices } from "./devices";
import { Engine } from "./engine";
import { MeetIcon } from "./icons";
import { backPage, keepSpoken, meetError, spokenLang, teamHome } from "./lib";
import { takeNotes, type Notes, type NotesProblem, type Spoken } from "./notes";
import { DeviceSelects, SpokenSelect } from "./parts";
import { ReportView } from "./Report";
import { Face, local, Room, useEngine, Video } from "./Room";
import { sounds } from "./sounds";
import { useT } from "./strings";
import type { ByeReason, MeetInfo, Ticket } from "./types";
import { useApp } from "./useApp";
import { useScreen } from "./useScreen";

const NAME = "psi_meet_name";
const guestName = () => {
  try {
    return localStorage.getItem(NAME) || "";
  } catch {
    return "";
  }
};

/** /meet/<code>: the door (name, picture, microphone), the room, then the report. */
export default function Meeting() {
  useApp();
  const { code = "" } = useParams();
  const [info, setInfo] = useState<MeetInfo | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => {
    setError(null);
    api<MeetInfo>(`meet/${encodeURIComponent(code)}`).then(setInfo, setError);
  }, [code]);
  useEffect(load, [load]);
  useEffect(() => {
    document.title = info?.title ? `${info.title} · PSIPROD Meet` : "PSIPROD Meet";
  }, [info]);
  if (error || !info) return <PublicFrame>{error ? <Failed error={error} again={load} /> : <div className="grid place-items-center py-24"><Spinner /></div>}</PublicFrame>;
  return <Open key={code} code={code} info={info} />;
}

function Failed({ error, again }: { error: unknown; again: () => void }) {
  const t = useT();
  const signIn = error instanceof ApiError && error.status === 401;
  const known = error instanceof ApiError && error.status < 500 && error.status !== 429;
  return (
    <div className={cn(cardCls, "mx-auto mt-10 max-w-md p-8 text-center")}>
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-brand/10 text-brand-600"><MeetIcon n="cameraOff" /></span>
      <p className="mt-4 font-medium">{meetError(error, t)}</p>
      <div className="mt-5 flex justify-center gap-2">
        {signIn && <a href="/mail" className="inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">{t("Sign in")}</a>}
        {!known && <Button variant="primary" onClick={again}>{t("Try again")}</Button>}
        {backPage() && <a href={backPage()} className="inline-flex h-10 items-center rounded-lg border border-fg/10 px-4 text-sm font-medium hover:bg-brand/10">{t("Back")}</a>}
      </div>
    </div>
  );
}

function Open({ code, info }: { code: string; info: MeetInfo }) {
  const call = info.kind === "call";
  const audioOnly = new URLSearchParams(window.location.search).get("audio") === "1";
  const devices = useDevices(call ? (audioOnly ? "off" : "on") : "kept");
  const [room, setRoom] = useState<{ engine: Engine; ticket: Ticket } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [joining, setJoining] = useState(false);
  const [spoken, setSpoken] = useState<Spoken>(spokenLang);
  const pickSpoken = (v: Spoken) => {
    setSpoken(v);
    keepSpoken(v);
  };

  const join = useCallback(async (name?: string) => {
    setJoining(true);
    setError(null);
    try {
      const ticket = await api<Ticket>(`meet/${code}/join`, { method: "POST", json: { name } });
      setRoom({ engine: new Engine(ticket), ticket });
    } catch (e) {
      setError(e);
    }
    setJoining(false);
  }, [code]);

  // A call: nothing to fill in, straight to the room.
  const asked = useRef(false);
  useEffect(() => {
    if (!call || asked.current) return;
    asked.current = true;
    void join();
  }, [call, join]);

  if (room) {
    return (
      <LangProvider value={visitorLang()}>
        <Inside key={room.ticket.key} {...room} code={code} info={info} devices={devices} spoken={spoken} onSpoken={pickSpoken} again={() => { setRoom(null); if (call) void join(); }} />
      </LangProvider>
    );
  }
  return (
    <PublicFrame>
      {call ? (error ? <Failed error={error} again={() => void join()} /> : <div className="grid place-items-center py-24"><Spinner /></div>) : (
        <Door info={info} devices={devices} spoken={spoken} onSpoken={pickSpoken} joining={joining} error={error} onJoin={join} />
      )}
    </PublicFrame>
  );
}

/* ---------------------------------------------------------------- before */

function Door({ info, devices, spoken, onSpoken, joining, error, onJoin }: { info: MeetInfo; devices: Devices; spoken: Spoken; onSpoken: (v: Spoken) => void; joining: boolean; error: unknown; onJoin: (name?: string) => Promise<void> }) {
  const t = useT();
  const [name, setName] = useState(guestName);
  const [more, setMore] = useState(false);
  const me = info.me;
  const shownName = me?.name || name;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (joining || (!me && !name.trim())) return;
    if (!me) {
      try {
        localStorage.setItem(NAME, name.trim());
      } catch {
        /* private browsing */
      }
    }
    void onJoin(name.trim());
  };
  const denied = devices.problems.audio === "denied" || devices.problems.video === "denied";
  const missing = !denied && devices.problems.audio;
  const round = "grid h-12 w-12 place-items-center rounded-full transition-colors";
  return (
    <div className="grid items-center gap-6 py-2 lg:grid-cols-[1.35fr_1fr] lg:gap-10 lg:py-10">
      <div>
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-[#1d1e22] sm:aspect-video">
          {devices.camera ? <Video stream={local(devices.camera)} mirror={devices.front} /> : (
            <div className="absolute inset-0 grid place-items-center pb-10"><Face name={shownName || "?"} photo={me?.photo || ""} className="h-24 w-24 text-3xl" /></div>
          )}
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-3">
            <button type="button" onClick={() => devices.toggleMic()} title={t(devices.micOn ? "Turn off the microphone" : "Turn on the microphone")} aria-label={t(devices.micOn ? "Turn off the microphone" : "Turn on the microphone")} className={cn(round, devices.micOn ? "bg-black/60 text-white hover:bg-black/80" : "bg-white text-ink")}>
              <MeetIcon n={devices.micOn ? "mic" : "micOff"} />
            </button>
            <button type="button" onClick={devices.toggleCamera} title={t(devices.cameraOn ? "Turn off the camera" : "Turn on the camera")} aria-label={t(devices.cameraOn ? "Turn off the camera" : "Turn on the camera")} className={cn(round, devices.cameraOn ? "bg-black/60 text-white hover:bg-black/80" : "bg-white text-ink")}>
              <MeetIcon n={devices.cameraOn ? "camera" : "cameraOff"} />
            </button>
            <button type="button" onClick={() => setMore(!more)} aria-expanded={more} title={t("Settings")} aria-label={t("Settings")} className={cn(round, "bg-black/60 text-white hover:bg-black/80")}><I n="settings" className="h-[22px] w-[22px]" /></button>
          </div>
        </div>
        {more && <div className={cn(cardCls, "mt-3 space-y-4 p-4")}><DeviceSelects devices={devices} /></div>}
      </div>

      <form onSubmit={submit} className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight"><bdi>{info.title || "PSIPROD Meet"}</bdi></h1>
          <p className="mt-1 text-sm text-fg/60">{t("Organised by {name}", { name: info.host })}</p>
        </div>
        {denied && <Notice>{t("The browser does not let this page use the microphone or the camera. Allow them with the icon next to the address, then reload the page.")}</Notice>}
        {missing && <Notice tone="info">{t(missing === "busy" ? "The microphone is used by another application." : "No microphone was found: you can still see, hear and write.")}</Notice>}
        {!me && (
          <Field label={t("Your name")}>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" required dir="auto" className="h-11 !text-base" />
          </Field>
        )}
        <SpokenSelect value={spoken} onChange={onSpoken} />
        <p className="flex items-start gap-2 rounded-lg bg-brand/10 px-3 py-2 text-[13px] text-fg/80">
          <MeetIcon n="notes" className="mt-0.5 h-4 w-4" />
          <span>{t("What is said in this meeting is written down by a computer to make its report. The sound and the picture are not recorded.")}</span>
        </p>
        {error ? <Notice>{meetError(error, t)}</Notice> : null}
        <Button type="submit" variant="primary" disabled={joining || (!me && !name.trim())} className="h-12 w-full text-base">{t(joining ? "One moment…" : me ? "Join as {name}" : "Ask to join", { name: me?.name || "" })}</Button>
      </form>
    </div>
  );
}

/* ---------------------------------------------------------------- during */

function Inside({ engine, ticket, code, info, devices, spoken, onSpoken, again }: { engine: Engine; ticket: Ticket; code: string; info: MeetInfo; devices: Devices; spoken: Spoken; onSpoken: (v: Spoken) => void; again: () => void }) {
  const s = useEngine(engine);
  const screen = useScreen(engine);
  const call = info.kind === "call";

  useEffect(() => engine.give("audio", devices.mic), [engine, devices.mic]);
  useEffect(() => engine.give("video", devices.camera), [engine, devices.camera]);
  useEffect(() => engine.tell({ audio: devices.micOn, video: devices.cameraOn }), [engine, devices.micOn, devices.cameraOn, s.phase, s.again]);
  // A closed tab leaves at once.
  useEffect(() => {
    const bye = () => engine.leave();
    window.addEventListener("pagehide", bye);
    return () => window.removeEventListener("pagehide", bye);
  }, [engine]);

  const [toast, setToast] = useState("");
  const timer = useRef(0);
  const say = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(""), 5000);
  }, []);
  const t = useT();
  engine.onKnock = sounds.knock;
  engine.onCame = sounds.came;
  engine.onMuted = (by) => {
    devices.toggleMic(false);
    say(t("{name} turned off your microphone.", { name: by }));
  };

  /* What is said, for the report. */
  const notes = useRef<Notes | null>(null);
  const [problem, setProblem] = useState<NotesProblem | null>(null);
  const writing = s.phase === "in" && !!s.room?.notes;
  useEffect(() => {
    if (!writing || !devices.mic) return;
    const n = takeNotes({ track: devices.mic, lang: spoken, url: ticket.voice, key: ticket.key, say: (text) => engine.send({ t: "say", text }), onProblem: setProblem });
    notes.current = n;
    return () => {
      if (notes.current === n) notes.current = null;
      void n.finish();
    };
  }, [writing, devices.mic, spoken, engine, ticket]);
  useEffect(() => notes.current?.hear(devices.micOn), [devices.micOn, writing, devices.mic, spoken]);
  // Told when it starts during the meeting; at the start, the door says it.
  const wasWriting = useRef<boolean | null>(null);
  const noted = s.phase === "in" ? !!s.room?.notes : null;
  useEffect(() => {
    if (noted === null) return;
    if (wasWriting.current !== null && wasWriting.current !== noted) say(t(noted ? "What is said is now written down for the report." : "What is said is no longer written down."));
    wasWriting.current = noted;
  }, [noted, say, t]);

  const [leaving, setLeaving] = useState(false);
  const leave = useCallback(async (all?: boolean) => {
    setLeaving(true);
    // The last sentence still has to be written down.
    await notes.current?.finish();
    if (all) engine.send({ t: "end" });
    else engine.leave();
  }, [engine]);

  // A call rings, and ends with the last of the others.
  const others = s.people.length - 1;
  const met = useRef(false);
  if (others > 0) met.current = true;
  const alone = call && s.phase === "in" && !s.again && others <= 0;
  useEffect(() => {
    if (!alone) return;
    if (met.current) {
      const end = window.setTimeout(() => engine.leave(), 3000);
      return () => window.clearTimeout(end);
    }
    sounds.ringing();
    const ring = window.setInterval(sounds.ringing, 4000);
    const end = window.setTimeout(() => engine.leave(), 60_000);
    return () => {
      window.clearInterval(ring);
      window.clearTimeout(end);
    };
  }, [alone, engine]);

  const over = s.phase === "over";
  const stopScreen = screen.stop;
  useEffect(() => {
    if (!over) return;
    stopScreen();
    const back = backPage();
    // After a call, back to the conversation.
    if (back && call) window.location.replace(back);
  }, [over, stopScreen, call]);

  if (over) return <PublicFrame><Over code={code} info={info} reason={s.reason ?? "left"} session={s.room?.session ?? 0} again={again} /></PublicFrame>;
  if (s.phase === "in" && s.room) {
    return <Room engine={engine} devices={devices} screen={screen} code={code} spoken={spoken} onSpoken={onSpoken} notesProblem={problem} toast={toast} say={say} leaving={leaving} onLeave={(all) => void leave(all)} />;
  }
  return <PublicFrame><Wait info={info} waiting={s.phase === "waiting"} onLeave={() => engine.leave()} /></PublicFrame>;
}

function Wait({ info, waiting, onLeave }: { info: MeetInfo; waiting: boolean; onLeave: () => void }) {
  const t = useT();
  return (
    <div className={cn(cardCls, "mx-auto mt-10 max-w-md p-8 text-center")} role="status">
      <Spinner className="h-9 w-9 text-brand" />
      <p className="mt-5 text-lg font-semibold">{t(waiting ? "You will be let in soon" : "Connecting…")}</p>
      {waiting && <p className="mt-1.5 text-sm text-fg/60">{t("{name} has been told that you are here. Keep this page open.", { name: info.host })}</p>}
      <Button className="mt-6" onClick={onLeave}>{t("Cancel")}</Button>
    </div>
  );
}

/* ---------------------------------------------------------------- after */

const REASONS: Record<ByeReason, string> = {
  left: "You have left the meeting",
  ended: "The meeting is over",
  refused: "The organiser did not let you in",
  removed: "You were removed from the meeting",
  full: "This meeting is full (30 people)",
  replaced: "You joined from another window",
  lost: "The connection was lost",
  key: "Your invitation to the room has expired. Please join again.",
};

function Over({ code, info, reason, session, again }: { code: string; info: MeetInfo; reason: ByeReason; session: number; again: () => void }) {
  const t = useT();
  const call = info.kind === "call";
  const text = call && (reason === "left" || reason === "ended") ? "The call has ended" : REASONS[reason];
  const back = !["refused", "removed"].includes(reason) && !call;
  return (
    <div className="space-y-6 py-4">
      <div className={cn(cardCls, "flex flex-wrap items-center justify-between gap-4 p-5")}>
        <div className="min-w-0">
          <h1 className="text-lg font-semibold">{t(text)}</h1>
          <p className="text-sm text-fg/60">{info.me ? info.title : t("Thank you, and see you soon.")}</p>
        </div>
        <div className="flex gap-2">
          {back && <Button onClick={again}>{t("Join again")}</Button>}
          {info.me && <a href={backPage() || teamHome()} className="inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">{t("Close")}</a>}
        </div>
      </div>
      {info.me && session > 0 && !call && <ReportView code={code} session={session} />}
    </div>
  );
}
