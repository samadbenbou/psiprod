const PATHS: Record<string, string[]> = {
  pin: ["M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z", "M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"],
  video: ["M4 6h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z", "m15 10.500 6-3.500v10l-6-3.500"],
  door: ["M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16", "M3 21h18", "M15 12h.01"],
  sync: ["M8 2v4", "M16 2v4", "M3 10h18", "M21 13V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h6", "M14 18h7", "m18 15 3 3-3 3"],
  more: ["M12 5h.01", "M12 12h.01", "M12 19h.01"],
};

/** Icons used only by the calendar; the shared ones are in ../suite/icons. */
export function CalIcon({ n, className = "h-[18px] w-[18px]" }: { n: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={n === "more" ? 2.6 : 1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {PATHS[n].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
