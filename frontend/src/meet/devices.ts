import { useCallback, useEffect, useRef, useState } from "react";

/** The microphone, the camera and the loudspeaker of this person, before and during the meeting. */
export type DeviceProblem = "denied" | "missing" | "busy";
type Picked = { mic: string; camera: string; speaker: string };
const KEY = "psi_meet_devices";

const read = (): Partial<Picked> & { audio?: boolean; video?: boolean } => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
};
const write = (v: object) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), ...v }));
  } catch {
    /* private browsing */
  }
};
const problemOf = (e: unknown): DeviceProblem => {
  const name = (e as Error)?.name;
  return name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" || name === "OverconstrainedError" ? "missing" : "busy";
};

export const canShareScreen = typeof navigator.mediaDevices?.getDisplayMedia === "function" && !/Android|iPhone|iPad/i.test(navigator.userAgent);
export const canPickSpeaker = typeof (HTMLMediaElement.prototype as { setSinkId?: unknown }).setSinkId === "function";

/** `video`: "kept" is the choice of the last meeting. */
export function useDevices(video: "on" | "off" | "kept") {
  const kept = useRef(read());
  const [picked, setPicked] = useState<Picked>({ mic: kept.current.mic ?? "", camera: kept.current.camera ?? "", speaker: kept.current.speaker ?? "" });
  const [mic, setMic] = useState<MediaStreamTrack | null>(null);
  const [camera, setCamera] = useState<MediaStreamTrack | null>(null);
  const [micOn, setMicOn] = useState(kept.current.audio !== false);
  const [cameraOn, setCameraOn] = useState(video === "on" || (video === "kept" && kept.current.video !== false));
  const [problems, setProblems] = useState<{ audio?: DeviceProblem; video?: DeviceProblem }>({});
  const [front, setFront] = useState(true);
  const [list, setList] = useState<MediaDeviceInfo[]>([]);
  const live = useRef({ mic, camera, gone: false });
  live.current.mic = mic;
  live.current.camera = camera;

  const refresh = useCallback(() => void navigator.mediaDevices?.enumerateDevices().then(setList, () => {}), []);
  useEffect(() => {
    refresh();
    navigator.mediaDevices?.addEventListener?.("devicechange", refresh);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", refresh);
  }, [refresh]);
  // The light of the camera never stays on after the page.
  useEffect(() => {
    live.current.gone = false;
    return () => {
      live.current.gone = true;
      live.current.mic?.stop();
      live.current.camera?.stop();
    };
  }, []);

  // The microphone stays open when it is off (only silent), so that it comes back at once.
  const [micTry, setMicTry] = useState(0);
  useEffect(() => {
    let old = false;
    const open = async (id: string): Promise<MediaStreamTrack> => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(id ? { deviceId: { exact: id } } : {}) } });
        return s.getAudioTracks()[0];
      } catch (e) {
        if (id && problemOf(e) === "missing") return open("");
        throw e;
      }
    };
    const start = async () => {
      if (!navigator.mediaDevices) throw new DOMException("", "NotFoundError");
      const t = await open(picked.mic);
      if (old || live.current.gone) return t.stop();
      live.current.mic?.stop();
      // Unplugged: the next one takes over.
      t.onended = () => setMicTry((n) => n + 1);
      setMic(t);
      setProblems((p) => ({ ...p, audio: undefined }));
      refresh();
    };
    start().catch((e) => {
      if (old) return;
      setMic(null);
      setProblems((p) => ({ ...p, audio: problemOf(e) }));
    });
    return () => void (old = true);
  }, [picked.mic, micTry, refresh]);
  useEffect(() => {
    if (mic) mic.enabled = micOn;
  }, [mic, micOn]);

  const [cameraTry, setCameraTry] = useState(0);
  useEffect(() => {
    if (!cameraOn) {
      live.current.camera?.stop();
      return setCamera(null);
    }
    let old = false;
    const open = async (id: string): Promise<MediaStreamTrack> => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 }, ...(id ? { deviceId: { exact: id } } : { facingMode: front ? "user" : "environment" }) } });
        return s.getVideoTracks()[0];
      } catch (e) {
        if (id && problemOf(e) === "missing") return open("");
        throw e;
      }
    };
    const start = async () => {
      if (!navigator.mediaDevices) throw new DOMException("", "NotFoundError");
      // A phone cannot open its two cameras together.
      live.current.camera?.stop();
      const t = await open(picked.camera);
      if (old || live.current.gone) return t.stop();
      t.onended = () => setCameraTry((n) => n + 1);
      setCamera(t);
      setProblems((p) => ({ ...p, video: undefined }));
      refresh();
    };
    start().catch((e) => {
      if (old) return;
      setCamera(null);
      setCameraOn(false);
      setProblems((p) => ({ ...p, video: problemOf(e) }));
    });
    return () => void (old = true);
  }, [cameraOn, picked.camera, front, cameraTry, refresh]);

  const pick = (kind: keyof Picked, id: string) => {
    setPicked((p) => ({ ...p, [kind]: id }));
    write({ [kind]: id });
  };
  return {
    mic, camera, micOn: micOn && !!mic, cameraOn: cameraOn && !!camera, problems, picked, pick, front,
    mics: list.filter((d) => d.kind === "audioinput" && d.deviceId),
    cameras: list.filter((d) => d.kind === "videoinput" && d.deviceId),
    speakers: canPickSpeaker ? list.filter((d) => d.kind === "audiooutput" && d.deviceId) : [],
    toggleMic: (on?: boolean) => {
      if (!mic) return setMicTry((n) => n + 1);
      const v = on ?? !micOn;
      mic.enabled = v;
      setMicOn(v);
      write({ audio: v });
    },
    toggleCamera: () => {
      setCameraOn(!cameraOn);
      write({ video: !cameraOn });
    },
    /** Front or back camera of a phone. */
    flip: () => {
      setPicked((p) => ({ ...p, camera: "" }));
      setFront((v) => !v);
    },
  };
}
export type Devices = ReturnType<typeof useDevices>;
