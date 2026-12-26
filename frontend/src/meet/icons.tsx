import { cn } from "../lib/utils";

const SLASH = "M3 3l18 18";
const PATHS: Record<string, string> = {
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM19 11v1a7 7 0 0 1-14 0v-1M12 19v3M8.5 22h7",
  micOff: `M9 9v3a3 3 0 0 0 5.100 2.100M15 11V6a3 3 0 0 0-5.700-1.300M19 11v1a7 7 0 0 1-.8 3.200M5 11v1a7 7 0 0 0 10.500 6M12 19v3M8.500 22h7${SLASH}`,
  camera: "M15.500 10.500l5.200-3a.9.9 0 0 1 1.300.8v7.400a.9.9 0 0 1-1.300.8l-5.200-3M4 6h9.500a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z",
  cameraOff: `M10.500 6h3a2 2 0 0 1 2 2v3l5.200-3.500a.9.9 0 0 1 1.300.8v7.400a.9.9 0 0 1-.7.800M15.500 15.500V16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h1${SLASH}`,
  screen: "M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 21h8M12 14V8M9 10.500l3-3 3 3",
  hand: "M18 11V6.500a1.500 1.500 0 0 0-3 0V11M15 10.500v-6a1.500 1.500 0 0 0-3 0V10M12 10.500v-5a1.500 1.500 0 0 0-3 0v7.500M18 9.500a1.500 1.500 0 0 1 3 0V14a8 8 0 0 1-8 8h-1.500a6.500 6.500 0 0 1-5-2.300L3 15.500a1.500 1.500 0 0 1 2.300-1.900L9 17",
  hangup: "M22 14.500c.2-1.700-.6-3.200-2.300-4.200A15.500 15.500 0 0 0 12 8.300c-2.900 0-5.500.7-7.700 2C2.600 11.300 1.800 12.800 2 14.500l.1 1a1.200 1.200 0 0 0 1.500 1l3.700-.9a1.200 1.200 0 0 0 .9-1.100v-2.100a13 13 0 0 1 7.600 0v2.100c0 .5.400 1 .9 1.100l3.700.9a1.200 1.200 0 0 0 1.500-1Z",
  captions: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM10.500 10.500a2 2 0 1 0 0 3M17.500 10.500a2 2 0 1 0 0 3",
  notes: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8ZM14 2v6h6M8 13h8M8 17h5",
  flip: "M4 8h3l1.500-2.500h7L17 8h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM8.500 13a3.500 3.500 0 0 1 6.300-1.500M15.500 14.500a3.500 3.500 0 0 1-6.300 1.500M15 9.500v2h-2M9 18v-2h2",
  pin: "M12 17v5M8 3h8l-1 7 3 3v2H6v-2l3-3Z",
};

/** Drawings of the meeting, on the grid of those of the admin; the shared ones are in ../suite/icons. */
export function MeetIcon({ n, className = "h-[22px] w-[22px]" }: { n: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("shrink-0", className)} aria-hidden="true">
      <path d={PATHS[n]} stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
