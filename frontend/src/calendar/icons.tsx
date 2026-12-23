const PATHS: Record<string, string> = {
  pin: "M12 22s7-6.3 7-12a7 7 0 1 0-14 0c0 5.7 7 12 7 12ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  video: "M23 7l-7 5 7 5V7zM1 5h15v14H1z",
  door: "M5 21V4h14v17M3 21h18M15 12.5h.01",
  sync: "M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15",
  tasks: "M9 6h12M9 12h12M9 18h12M3 6l1.2 1.2L6.500 5M3 12l1.200 1.200L6.500 11M3 18l1.200 1.200L6.500 17",
  external: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3",
  more: "M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
};

/** Icons used only by the calendar, drawn like those of the admin; the shared ones are in ../suite/icons. */
export function CalIcon({ n, className = "h-[18px] w-[18px]" }: { n: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d={PATHS[n]} stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
