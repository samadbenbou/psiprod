import { useEffect, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { SettingsMenu, type SettingsGroup } from "../components/SettingsMenu";
import { scrollToTop } from "../lib/scroll";
import { useWide } from "../suite/SuiteShell";
import { tr } from "./i18n";
import { Icon } from "./ui";

type Group = Omit<SettingsGroup, "items"> & { items: { key: string; icon: string; title: string; hint?: string }[] };

/**
 * A settings page of the admin in sections. Phones open on the menu, then show one section at a time;
 * computers always show a section beside the menu. The open section is in the address (#key). Texts are translated here.
 */
export function SettingsFrame({ groups, children }: { groups: Group[]; children: (section: string) => ReactNode }) {
  const wide = useWide();
  const { pathname, hash } = useLocation();
  const keys = groups.flatMap((g) => g.items.map((x) => x.key));
  const picked = keys.find((k) => `#${k}` === hash);
  const current = picked ?? (wide ? keys[0] : null);
  useEffect(() => {
    scrollToTop();
  }, [picked]);
  const menu = <SettingsMenu side={wide} label={tr("Sections des paramètres")} current={current} groups={groups.map((g) => ({ ...g, title: tr(g.title), items: g.items.map((x) => ({ ...x, to: `${pathname}#${x.key}`, title: tr(x.title), hint: x.hint && tr(x.hint) })) }))} />;
  if (wide)
    return (
      <div className="grid grid-cols-[270px_minmax(0,1fr)] items-start gap-6">
        <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto pb-4 [scrollbar-width:none]">{menu}</div>
        <div className="min-w-0">{children(current!)}</div>
      </div>
    );
  if (!current) return menu;
  return (
    <>
      <Link to={pathname} className="-ms-2 mb-3 inline-flex h-11 items-center gap-2 rounded-full px-2 font-semibold active:bg-brand/10">
        <Icon name="back" className="h-5 w-5" /> {tr("Tous les paramètres")}
      </Link>
      {children(current)}
    </>
  );
}
