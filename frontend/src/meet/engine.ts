import type { ByeReason, ChatMessage, Kind, Person, Role, RoomInfo, Ticket } from "./types";

/**
 * The connection of this browser to a room: one WebSocket for who is there and the chat, and two WebRTC connections to
 * Cloudflare, `pub` that sends and `sub` that receives. Nothing here draws: Room.tsx reads `state` and the streams.
 *
 * What is sent and received is not commanded step by step. The engine compares what it should send (`mine`) and receive
 * (the tracks of the people) with what it does, and closes the gap; after a cut it starts again from nothing.
 */

export type EngineState = {
  phase: "connecting" | "waiting" | "in" | "over";
  /** The connection was cut and is coming back. */
  again: boolean;
  reason: ByeReason | null;
  id: string;
  role: Role;
  room: RoomInfo | null;
  people: Person[];
  waiting: { id: string; name: string }[];
  chat: ChatMessage[];
  /** The last things said, for the captions. */
  lines: { n: number; id: string; name: string; text: string }[];
  /** People speaking now, and who spoke last (never this person). */
  speaking: ReadonlySet<string>;
  lead: string;
};

type Rpc = { resolve: (v: any) => void; reject: (e: Error) => void; timer: number };
type Sent = { transceiver: RTCRtpTransceiver; track: MediaStreamTrack };
type Got = { id: string; kind: Kind; name: string; mid: string; big: boolean; stream: MediaStream; /** Large, but it comes small: when to ask again. */ again?: { at: number; wait: number } };

const KINDS: Kind[] = ["audio", "video", "screen", "screenAudio"];
/** The first 40 seconds: later, most cuts come from a phone that slept, and a tap brings the page back. */
const WAITS = [300, 1000, 2000, 4000, 5000, 5000, 8000, 8000, 10_000, 15_000, 20_000, 30_000];
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
/** Loud enough to be a voice (0 to 1). */
const VOICE = 0.012;

export const mediaKey = (id: string, kind: Kind) => `${id}:${kind}`;

export class Engine {
  state: EngineState = { phase: "connecting", again: false, reason: null, id: "", role: "guest", room: null, people: [], waiting: [], chat: [], lines: [], speaking: new Set(), lead: "" };
  /** Sound and pictures of the others, by mediaKey. */
  streams: ReadonlyMap<string, MediaStream> = new Map();
  onKnock?: (name: string) => void;
  onCame?: () => void;
  onMessage?: (m: ChatMessage) => void;
  onMuted?: (by: string) => void;

  private listeners = new Set<() => void>();
  private ws: WebSocket | null = null;
  private tries = 0;
  private heard = 0;
  private closed = false;
  private rpcs = new Map<number, Rpc>();
  private n = 0;
  private ice: RTCIceServer[] = [];

  private mine = new Map<Kind, MediaStreamTrack>();
  private pub: RTCPeerConnection | null = null;
  private sent = new Map<Kind, Sent>();
  private sub: RTCPeerConnection | null = null;
  private got = new Map<string, Got>();
  /** Tracks that did not come yet: when to ask again. */
  private later = new Map<string, { tries: number; at: number }>();
  private big: ReadonlySet<string> = new Set();
  /** What came of the pictures until the last look, and until when only small ones are asked for: the connection is too slow. */
  private flow = { got: 0, lost: 0, smallUntil: 0, pause: 15_000, bad: 0 };
  /** Rises at each new connection: work started before it stops. */
  private era = 0;
  private busy = { pub: false, sub: false };
  private dirty = { pub: false, sub: false };
  private timers: number[] = [];
  private meter: { ctx: AudioContext; node: AnalyserNode; source: MediaStreamAudioSourceNode; track: MediaStreamTrack } | null = null;

  constructor(private ticket: Ticket) {
    this.connect();
    this.timers.push(
      window.setInterval(() => this.check(25_000), 10_000),
      window.setInterval(() => this.listen(), 250),
      window.setInterval(() => void this.weigh(), 4000),
      window.setInterval(() => this.later.size && void this.run("sub"), 1000),
    );
    window.addEventListener("online", this.wake);
    document.addEventListener("visibilitychange", this.wake);
  }

  subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  };
  snapshot = () => this.state;
  private set(change: Partial<EngineState>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((f) => f());
  }

  /* ---------------------------------------------------------------- socket */

  private connect() {
    const ws = new WebSocket(this.ticket.url, ["psi", this.ticket.key]);
    this.ws = ws;
    this.heard = Date.now();
    ws.onmessage = (e) => {
      if (ws !== this.ws) return;
      this.heard = Date.now();
      if (e.data !== "pong") this.receive(JSON.parse(e.data));
    };
    ws.onclose = () => ws === this.ws && this.cut();
  }
  /** A phone that changes network keeps a dead socket for minutes: no answer for `patience` ms means that it is cut. */
  private check(patience: number) {
    const ws = this.ws;
    if (!ws) return;
    if (Date.now() - this.heard > patience) {
      ws.close();
      return this.cut();
    }
    if (ws.readyState === WebSocket.OPEN) ws.send("ping");
  }
  private cut() {
    this.ws = null;
    this.stopMedia();
    if (this.closed) return;
    const pause = WAITS[this.tries++];
    if (pause === undefined || (!this.state.room && this.state.phase === "connecting" && this.tries > 5)) return this.over("lost");
    this.set({ again: this.state.phase !== "connecting" });
    this.timers.push(window.setTimeout(() => !this.closed && !this.ws && this.connect(), pause));
  }
  /** The network or the page is back: no need to wait for the next try. */
  private wake = () => {
    if (document.visibilityState !== "visible" || this.closed) return;
    if (this.ws) {
      const asked = Date.now();
      this.check(25_000);
      this.timers.push(window.setTimeout(() => this.heard < asked && this.check(0), 4000));
      return;
    }
    this.tries = 0;
    this.connect();
  };
  private over(reason: ByeReason) {
    if (this.closed) return;
    this.closed = true;
    this.ws?.close();
    this.ws = null;
    this.stopMedia();
    this.timers.forEach((t) => window.clearInterval(t));
    window.removeEventListener("online", this.wake);
    document.removeEventListener("visibilitychange", this.wake);
    void this.meter?.ctx.close();
    this.meter = null;
    this.set({ phase: "over", reason, again: false });
  }

  send(data: Record<string, unknown>) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(data));
  }
  leave() {
    this.send({ t: "leave" });
    this.over("left");
  }
  private rpc<T = any>(op: string, data: Record<string, unknown> = {}): Promise<T> {
    return new Promise((resolve, reject) => {
      if (this.ws?.readyState !== WebSocket.OPEN) return reject(new Error("closed"));
      const id = ++this.n;
      const timer = window.setTimeout(() => {
        this.rpcs.delete(id);
        reject(new Error("timeout"));
      }, 20_000);
      this.rpcs.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ t: "rpc", id, op, ...data }));
    });
  }

  private receive(m: any) {
    switch (m.t) {
      case "waiting":
        this.tries = 0;
        return this.set({ phase: "waiting", again: false });
      case "welcome":
        this.tries = 0;
        this.stopMedia();
        this.ice = m.ice;
        this.set({ phase: "in", again: false, id: m.id, role: m.role, room: m.room, chat: m.chat });
        this.send({ t: "on", on: { audio: !!this.mine.get("audio")?.enabled, video: this.mine.has("video"), screen: this.mine.has("screen") } });
        void this.run("pub");
        return;
      case "people": {
        const before = new Set([...this.state.people.map((p) => p.id), ...this.state.waiting.map((p) => p.id)]);
        const known = this.state.people.length > 0;
        this.set({ people: m.people, waiting: m.waiting });
        for (const w of m.waiting) if (!before.has(w.id)) this.onKnock?.(w.name);
        if (known && m.people.some((p: Person) => p.id !== this.state.id && !before.has(p.id))) this.onCame?.();
        void this.run("sub");
        return;
      }
      case "room":
        return this.set({ room: m.room });
      case "chat":
        this.set({ chat: [...this.state.chat, m.message] });
        if (m.message.sender !== this.state.id) this.onMessage?.(m.message);
        return;
      case "line":
        return this.set({ lines: [...this.state.lines.slice(-3), { n: ++this.n, id: m.id, name: m.name, text: m.text }] });
      case "mute":
        return this.onMuted?.(m.by);
      case "bye":
        return this.over(m.reason);
      case "rpc": {
        const r = this.rpcs.get(m.id);
        if (!r) return;
        this.rpcs.delete(m.id);
        window.clearTimeout(r.timer);
        return m.ok ? r.resolve(m.result) : r.reject(new Error(m.error));
      }
    }
  }

  /* ---------------------------------------------------------------- what this person sends */

  /** Sends a track, replaces it, or stops (null). */
  give(kind: Kind, track: MediaStreamTrack | null) {
    if (track) this.mine.set(kind, track);
    else this.mine.delete(kind);
    if (kind === "audio") this.measure(track);
    if (this.state.phase === "in") void this.run("pub");
  }
  /** Tells the others that the microphone, the camera or the screen is on or off. */
  tell(on: Partial<Person["on"]>) {
    this.send({ t: "on", on });
  }
  /** The people whose picture is shown large. */
  want(big: ReadonlySet<string>) {
    if (big.size === this.big.size && [...big].every((id) => this.big.has(id))) return;
    this.big = big;
    void this.run("sub");
  }

  private wide(id: string) {
    return this.big.has(id) && Date.now() >= this.flow.smallUntil;
  }
  /** Large pictures that lose too much on the way are asked for small, and tried again later. */
  private async weigh() {
    const f = this.flow;
    let got = 0;
    let lost = 0;
    const small = new Set<string>();
    for (const x of ((await this.sub?.getStats()) ?? new Map()).values()) {
      if (x.type !== "inbound-rtp" || x.kind !== "video") continue;
      got += x.packetsReceived ?? 0;
      lost += x.packetsLost ?? 0;
      if (x.mid && x.frameWidth && Math.max(x.frameWidth, x.frameHeight) < 400) small.add(x.mid);
    }
    const [came, missed] = [got - f.got, lost - f.lost];
    Object.assign(f, { got, lost });
    if (f.smallUntil) {
      if (Date.now() < f.smallUntil) return;
      f.smallUntil = 0;
      return void this.run("sub");
    }
    if (came < 0 || came + missed < 60 || ![...this.got.values()].some((g) => g.kind === "video" && g.big)) return;
    f.bad = missed / (came + missed) > 0.08 ? f.bad + 1 : 0;
    if (f.bad >= 2) {
      f.bad = 0;
      f.smallUntil = Date.now() + f.pause;
      f.pause = Math.min(f.pause * 2, 120_000);
      void this.run("sub");
      return;
    }
    if (!missed) f.pause = Math.max(15_000, f.pause * 0.9);
    // When the sender stops its large picture for a moment, Cloudflare turns to the small one and stays there.
    const now = Date.now();
    const stuck = [...this.got.values()].filter((g) => g.kind === "video" && g.big && small.has(g.mid) && now >= (g.again?.at ?? 0));
    if (!stuck.length) return;
    for (const g of stuck) {
      const wait = Math.min((g.again?.wait ?? 4000) * 2, 60_000);
      g.again = { at: now + wait, wait };
    }
    for (const big of [false, true]) await this.rpc("size", { tracks: stuck.map((g) => ({ mid: g.mid, big })) }).catch(() => {});
  }

  /* ---------------------------------------------------------------- closing the gap */

  private stopMedia() {
    this.era++;
    for (const r of this.rpcs.values()) {
      window.clearTimeout(r.timer);
      r.reject(new Error("closed"));
    }
    this.rpcs.clear();
    this.stopSide("pub");
    this.stopSide("sub");
  }
  private stopSide(side: "pub" | "sub") {
    const pc = this[side];
    this[side] = null;
    if (pc) {
      pc.onconnectionstatechange = null;
      pc.close();
    }
    if (side === "pub") this.sent.clear();
    else {
      this.later.clear();
      if (this.got.size) {
        this.got.clear();
        this.publishStreams();
      }
    }
  }
  private publishStreams() {
    this.streams = new Map([...this.got].map(([k, g]) => [k, g.stream]));
    this.set({});
  }

  /** One piece of work at a time on each side; what changes in the meantime is done after. */
  private async run(side: "pub" | "sub") {
    this.dirty[side] = true;
    if (this.busy[side]) return;
    this.busy[side] = true;
    let bad = 0;
    while (this.dirty[side] && this.state.phase === "in" && this.ws) {
      this.dirty[side] = false;
      const era = this.era;
      try {
        await (side === "pub" ? this.syncPub(era) : this.syncSub(era));
        bad = 0;
      } catch (e) {
        // A new connection has started meanwhile: do the work again on it.
        this.dirty[side] = true;
        if (era !== this.era) continue;
        console.warn("PSIPROD Meet:", side, (e as Error).message);
        this.stopSide(side);
        await wait(Math.min(8000, 700 * 2 ** bad++));
      }
    }
    this.busy[side] = false;
  }

  private async open(side: "pub" | "sub", era: number) {
    const now = this[side];
    if (now) return now;
    await this.rpc("open", { which: side });
    if (era !== this.era) throw new Error("replaced");
    const pc = new RTCPeerConnection({ iceServers: this.ice, bundlePolicy: "max-bundle" });
    pc.onconnectionstatechange = () => {
      if (pc.connectionState !== "failed" || this[side] !== pc) return;
      this.stopSide(side);
      void this.run(side);
    };
    this[side] = pc;
    return pc;
  }

  private async syncPub(era: number) {
    const pc = await this.open("pub", era);
    const gone = [...this.sent].filter(([kind]) => !this.mine.has(kind));
    if (gone.length) {
      const mids = gone.map(([, s]) => s.transceiver.mid);
      for (const [kind, s] of gone) {
        s.transceiver.stop();
        this.sent.delete(kind);
      }
      await pc.setLocalDescription(await pc.createOffer());
      const { sdp } = await this.rpc("unpublish", { kinds: gone.map(([kind]) => kind), mids, sdp: pc.localDescription });
      if (sdp) await pc.setRemoteDescription(sdp);
    }
    // Another microphone or camera: nobody else notices.
    for (const [kind, s] of this.sent) {
      const track = this.mine.get(kind);
      if (track && track !== s.track) {
        await s.transceiver.sender.replaceTrack(track);
        s.track = track;
      }
    }
    const fresh = [...this.mine].filter(([kind, track]) => !this.sent.has(kind) && track.readyState === "live");
    if (!fresh.length) return;
    for (const [kind, track] of fresh) this.sent.set(kind, { track, transceiver: this.addSender(pc, kind, track) });
    await pc.setLocalDescription(await pc.createOffer());
    const { sdp } = await this.rpc("publish", { sdp: pc.localDescription, tracks: fresh.map(([kind]) => ({ kind, mid: this.sent.get(kind)?.transceiver.mid })) });
    await pc.setRemoteDescription(sdp);
    await this.connected(pc);
    await this.rpc("live");
  }

  private addSender(pc: RTCPeerConnection, kind: Kind, track: MediaStreamTrack) {
    // The small picture comes first: a browser short of power gives up the last ones.
    const sendEncodings: RTCRtpEncodingParameters[] =
      kind === "video"
        ? [{ rid: "b", scaleResolutionDownBy: 4, maxBitrate: 160_000 }, { rid: "a", scaleResolutionDownBy: 1, maxBitrate: 1_300_000 }]
        : kind === "screen" ? [{ maxBitrate: 2_500_000 }]
        : kind === "screenAudio" ? [{ maxBitrate: 128_000 }]
        : [{ maxBitrate: 40_000 }];
    const t = pc.addTransceiver(track, { direction: "sendonly", sendEncodings });
    if (kind === "video" || kind === "screen") {
      // Every browser reads VP8; iPhones would offer H.264 first.
      const codecs = RTCRtpReceiver.getCapabilities?.("video")?.codecs ?? [];
      const vp8 = codecs.filter((c) => /vp8/i.test(c.mimeType));
      if (vp8.length) t.setCodecPreferences?.([...vp8, ...codecs.filter((c) => !vp8.includes(c))]);
    }
    return t;
  }

  private connected(pc: RTCPeerConnection) {
    return new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => done(new Error("no connection")), 20_000);
      const check = () => {
        if (pc.connectionState === "connected") done();
        else if (pc.connectionState === "failed" || pc.connectionState === "closed" || pc.signalingState === "closed") done(new Error("connection failed"));
      };
      const done = (e?: Error) => {
        window.clearTimeout(timer);
        window.clearInterval(poll);
        pc.removeEventListener("connectionstatechange", check);
        if (e) reject(e);
        else resolve();
      };
      // close() on our side sends no event.
      const poll = window.setInterval(check, 500);
      pc.addEventListener("connectionstatechange", check);
      check();
    });
  }

  private async syncSub(era: number) {
    const wanted = new Map<string, { id: string; kind: Kind; name: string; big: boolean }>();
    for (const p of this.state.people) {
      if (p.id === this.state.id) continue;
      for (const kind of KINDS) {
        const name = p.tracks[kind];
        if (name) wanted.set(mediaKey(p.id, kind), { id: p.id, kind, name, big: this.wide(p.id) });
      }
    }
    for (const key of this.later.keys()) if (!wanted.has(key.split("|")[0])) this.later.delete(key);
    const gone = [...this.got].filter(([key, g]) => wanted.get(key)?.name !== g.name);
    if (gone.length) {
      for (const [key] of gone) this.got.delete(key);
      this.publishStreams();
      await this.rpc("drop", { mids: gone.map(([, g]) => g.mid) });
    }
    const now = Date.now();
    const id = (key: string, name: string) => `${key}|${name}`;
    const ask = [...wanted].filter(([key, w]) => !this.got.has(key) && (this.later.get(id(key, w.name))?.at ?? 0) <= now);
    if (ask.length) {
      const pc = await this.open("sub", era);
      const { tracks, sdp } = await this.rpc<{ tracks: { id: string; kind: Kind; name: string; mid: string | null; error: string }[]; sdp?: RTCSessionDescriptionInit }>("pull", { tracks: ask.map(([, w]) => w) });
      if (sdp) {
        await pc.setRemoteDescription(sdp);
        await pc.setLocalDescription(await pc.createAnswer());
        await this.rpc("answer", { which: "sub", sdp: pc.localDescription });
      }
      for (const [key, w] of ask) {
        const t = tracks.find((x) => x.id === w.id && x.kind === w.kind);
        const at = pc.getTransceivers().find((x) => t?.mid != null && x.mid === t.mid);
        const k = id(key, w.name);
        if (at) {
          this.later.delete(k);
          this.got.set(key, { ...w, mid: t!.mid!, stream: new MediaStream([at.receiver.track]) });
        } else {
          // Their first packets are not there yet.
          const tries = (this.later.get(k)?.tries ?? 0) + 1;
          this.later.set(k, { tries, at: now + Math.min(10_000, 500 * 2 ** tries) });
        }
      }
      this.publishStreams();
    }
    const resized = [...this.got].filter(([key, g]) => g.kind === "video" && wanted.get(key)?.big !== g.big);
    if (resized.length) {
      for (const [, g] of resized) g.big = this.wide(g.id);
      // Not worth starting again for: the picture is only smaller or larger than needed.
      await this.rpc("size", { tracks: resized.map(([, g]) => ({ mid: g.mid, big: g.big })) }).catch(() => {});
    }
  }

  /* ---------------------------------------------------------------- who speaks */

  private measure(track: MediaStreamTrack | null) {
    if (this.meter?.track === track) return;
    this.meter?.source.disconnect();
    if (!track) {
      void this.meter?.ctx.close();
      return void (this.meter = null);
    }
    const ctx = this.meter?.ctx ?? new AudioContext();
    const node = this.meter?.node ?? ctx.createAnalyser();
    const source = ctx.createMediaStreamSource(new MediaStream([track]));
    source.connect(node);
    this.meter = { ctx, node, source, track };
  }
  private listen() {
    if (this.state.phase !== "in") return;
    const now = new Set<string>();
    if (this.meter?.track.enabled) {
      const wave = new Float32Array(this.meter.node.fftSize);
      this.meter.node.getFloatTimeDomainData(wave);
      let sum = 0;
      for (const v of wave) sum += v * v;
      if (Math.sqrt(sum / wave.length) > VOICE) now.add(this.state.id);
    }
    let lead = "";
    let loudest = VOICE;
    const receivers = this.sub?.getTransceivers() ?? [];
    for (const g of this.got.values()) {
      if (g.kind !== "audio") continue;
      const level = receivers.find((t) => t.mid === g.mid)?.receiver.getSynchronizationSources?.()[0]?.audioLevel ?? 0;
      if (level > VOICE) now.add(g.id);
      if (level > loudest) [lead, loudest] = [g.id, level];
    }
    const { speaking } = this.state;
    if (now.size === speaking.size && [...now].every((x) => speaking.has(x)) && (!lead || lead === this.state.lead)) return;
    this.set({ speaking: now, lead: lead || this.state.lead });
  }
}
