import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { tr } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { useMove } from "../lib/motion";
import { cn, prefersReducedMotion } from "../lib/utils";
import { Menu, MenuLines, type MenuItem, type Spot } from "./Menu";

export const QUICK = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
export const EMOJIS = ["😀", "😅", "😊", "😍", "😘", "😎", "🤔", "😴", "😭", "😡", "🥳", "🤩", "👏", "👌", "💪", "🤝", "👋", "✌️", "👎", "🎉", "🔥", "💯", "✅", "❌", "👀", "🚀", "⭐", "💡", "📌", "⏰", "☕", "🎬", "📸", "🎨", "💻", "📅", "🌹", "💔"];

function Reactions({ mine, onPick }: { mine: string[]; onPick: (e: string) => void }) {
  const [all, setAll] = useState(false);
  const cell = "grid h-11 place-items-center rounded-full text-[26px] transition-transform active:scale-125 hover:bg-fg/[0.07] lg:h-9 lg:text-xl";
  return (
    <div className={cn("grid gap-0.5", all ? "max-h-52 grid-cols-7 overflow-y-auto" : "grid-cols-7")}>
      {(all ? [...QUICK, ...EMOJIS] : QUICK).map((e) => (
        <button key={e} type="button" aria-pressed={mine.includes(e)} aria-label={tr("Réagir avec {e}", { e })} onClick={() => onPick(e)} className={cn(cell, mine.includes(e) && "bg-brand/20")}>
          {e}
        </button>
      ))}
      {!all && (
        <button type="button" aria-label={tr("Autres réactions")} onClick={() => setAll(true)} className={cn(cell, "text-fg/65")}>
          <Icon name="plus" className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}

type Props = { at: Spot; /** The bubble that is held, lifted over the page on phones. */ bubble: HTMLElement | null; items: MenuItem[]; reactions: string[]; onReact?: (e: string) => void; onClose: () => void };

/** What can be done with a message. On phones the page behind is blurred and the message stays between the reactions and the menu. */
export function MessageMenu(props: Props) {
  const { at, bubble, items, reactions, onReact, onClose } = props;
  const pick = (e: string) => {
    onClose();
    onReact?.(e);
  };
  if (bubble && window.matchMedia("(max-width: 1023px)").matches) return <Lifted {...props} bubble={bubble} onPick={pick} />;
  return <Menu at={at} items={items} onClose={onClose} head={onReact && <div className="mb-1 border-b border-fg/[0.07] pb-1.5"><Reactions mine={reactions} onPick={pick} /></div>} />;
}

function Lifted({ bubble, items, reactions, onReact, onPick, onClose }: Props & { bubble: HTMLElement; onPick: (e: string) => void }) {
  const root = useMove<HTMLDivElement>();
  const stack = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const [from] = useState(() => bubble.getBoundingClientRect());
  const end = from.left + from.width / 2 > window.innerWidth / 2;

  useLayoutEffect(() => {
    const el = copy.current;
    const all = stack.current;
    if (!el || !all) return;
    const twin = bubble.cloneNode(true) as HTMLElement;
    twin.removeAttribute("id");
    twin.style.width = `${from.width}px`;
    twin.style.maxWidth = "none";
    el.replaceChildren(twin);
    // Where the message is, as far as the menu under it leaves room.
    const above = el.offsetTop;
    all.style.top = `${Math.max(56, Math.min(window.innerHeight - all.offsetHeight - 28, from.top - above))}px`;
    const shift = from.top - el.getBoundingClientRect().top;
    if (shift && !prefersReducedMotion()) el.animate([{ transform: `translateY(${shift}px)` }, {}], { duration: 260, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
    // Only once: the message may change behind.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return createPortal(
    <div ref={root} role="dialog" aria-modal="true" aria-label={tr("Message")} className="fixed inset-0 z-[110] text-fg">
      <div data-move="fade" onClick={onClose} className="absolute inset-0 bg-ink/45 backdrop-blur-md" />
      <div ref={stack} className="pointer-events-none absolute inset-x-3 flex flex-col gap-2">
        {onReact && (
          <div data-move="pop" className={cn("pointer-events-auto w-[21rem] max-w-full rounded-[28px] bg-raised p-1 shadow-2xl", end ? "self-end" : "self-start")}>
            <Reactions mine={reactions} onPick={onPick} />
          </div>
        )}
        <div ref={copy} inert className={cn("max-h-[34dvh] max-w-full overflow-hidden rounded-[18px]", end ? "self-end" : "self-start")} />
        <div data-move="pop" role="menu" className={cn("pointer-events-auto max-h-[52dvh] w-64 overflow-y-auto overscroll-contain rounded-2xl bg-raised p-1.5 shadow-2xl", end ? "self-end" : "self-start")}>
          <MenuLines items={items} onClose={onClose} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
