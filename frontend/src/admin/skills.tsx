import { useMemo, useState } from "react";
import { cn } from "../lib/utils";
import { tr } from "./i18n";
import { Icon, Input } from "./ui";

/** Offered first; those the team already uses are added to them. */
const SKILLS = [
  "After Effects", "Premiere Pro", "DaVinci Resolve", "Final Cut Pro", "Photoshop", "Illustrator", "InDesign", "Lightroom", "Figma", "Cinema 4D", "Blender", "Maya", "3ds Max", "Houdini", "ZBrush",
  "Unreal Engine", "Unity", "Octane Render", "Redshift", "V-Ray", "Substance 3D", "Nuke", "Mocha Pro", "Audition", "Pro Tools", "Logic Pro", "Ableton Live", "Adobe XD", "Sketch", "Canva", "CapCut",
  "Procreate", "SketchUp", "AutoCAD", "Lumion", "Motion design", "2D animation", "3D animation", "3D modeling", "VFX", "Video editing", "Color grading", "Sound design", "Filmmaking", "Photography",
  "Drone", "Directing", "Scriptwriting", "Storyboard", "Art direction", "Branding", "Logo design", "Graphic design", "Illustration", "Packaging", "UX/UI", "Web design", "Copywriting", "Translation",
  "SEO", "Social media", "Community management", "Meta Ads", "Google Ads", "TikTok Ads", "Google Analytics", "E-mail marketing", "Event planning", "Project management", "Sales", "Negotiation",
  "HTML", "CSS", "JavaScript", "TypeScript", "React", "Next.js", "Vue.js", "Node.js", "PHP", "Laravel", "Python", "WordPress", "Shopify", "WooCommerce", "Webflow", "Flutter", "React Native", "Swift",
  "Kotlin", "PostgreSQL", "MySQL", "Docker", "AWS", "Excel", "Word", "PowerPoint", "Notion", "Trello", "ChatGPT", "Midjourney", "Claude",
];
/** Buttons shown before anything is searched. */
const FIRST = 12;

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const splitList = (s: unknown) => String(s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

/** Skills as buttons: those chosen, then a search that offers others to add with a touch. Saved as text separated by commas. */
export function SkillsInput({ value, onChange, known = [], id }: { value: string; onChange: (v: string) => void; known?: string[]; id?: string }) {
  const [q, setQ] = useState("");
  const chosen = splitList(value);
  const taken = new Set(chosen.map(fold));
  const all = useMemo(() => {
    const seen = new Map<string, string>();
    for (const s of [...known, ...SKILLS]) if (!seen.has(fold(s))) seen.set(fold(s), s);
    return [...seen.values()];
  }, [known]);
  const needle = fold(q.trim());
  const starts = (s: string) => (fold(s).startsWith(needle) ? 0 : 1);
  const offered = all
    .filter((s) => !taken.has(fold(s)) && fold(s).includes(needle))
    .sort((a, b) => (needle ? starts(a) - starts(b) : 0))
    .slice(0, needle ? 20 : FIRST);
  const own = q.trim();
  const isNew = !!own && !taken.has(needle) && !all.some((s) => fold(s) === needle);

  const add = (names: string[]) => {
    const next = [...chosen];
    for (const n of names) if (!next.some((x) => fold(x) === fold(n))) next.push(all.find((s) => fold(s) === fold(n)) ?? n);
    onChange(next.join(", "));
    setQ("");
  };

  return (
    <div className="space-y-2.5">
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={tr("Compétences choisies")}>
          {chosen.map((s, i) => (
            <li key={`${s}-${i}`}>
              <button type="button" onClick={() => onChange(chosen.filter((_, j) => j !== i).join(", "))} aria-label={tr("Retirer {name}", { name: s })} className={cn(chip, "bg-brand text-white")}>
                <bdi>{s}</bdi>
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/35" />
        <Input
          id={id}
          type="search"
          value={q}
          onChange={(e) => {
            const v = e.target.value;
            // A list that is pasted, or a comma after a name.
            if (v.includes(",")) add(splitList(v));
            else setQ(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (own) add([own]);
            }
          }}
          placeholder={tr("Chercher ou ajouter…")}
          autoComplete="off"
          className="ps-9"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {isNew && (
          <button type="button" onClick={() => add([own])} className={cn(chip, "border border-dashed border-brand/50 text-brand-600")}>
            <Icon name="plus" className="h-3.5 w-3.5" />
            {tr("Ajouter « {name} »", { name: own })}
          </button>
        )}
        {offered.map((s) => (
          <button key={s} type="button" onClick={() => add([s])} className={cn(chip, "border border-fg/[0.12] text-fg/75 hover:border-fg/30 hover:text-fg")}>
            <Icon name="plus" className="h-3.5 w-3.5 text-fg/40" />
            <bdi>{s}</bdi>
          </button>
        ))}
      </div>
    </div>
  );
}

const chip = "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium";
