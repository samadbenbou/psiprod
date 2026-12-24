import { useState } from "react";
import { Icon } from "../admin/icons";
import { tr, uiLang } from "../admin/i18n";
import { Onboarding } from "./Onboarding";

const row = "flex min-h-14 w-full items-center gap-3.5 px-4 text-start text-[15px] font-medium active:bg-fg/[0.05]";

/** In the settings of the mobile app: its introduction again and the privacy policy. */
export function AboutApp() {
  const [intro, setIntro] = useState(false);
  return (
    <section className="divide-y divide-fg/[0.06] overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
      <button type="button" onClick={() => setIntro(true)} className={row}>
        <Icon name="sparkles" className="h-5 w-5 shrink-0 text-fg/60" />
        <span className="flex-1">{tr("Revoir la présentation")}</span>
      </button>
      <a href={`/${uiLang()}/privacy-policy`} target="_blank" rel="noreferrer" className={row}>
        <Icon name="shield" className="h-5 w-5 shrink-0 text-fg/60" />
        <span className="flex-1">{tr("Politique de confidentialité")}</span>
      </a>
      {intro && <Onboarding onDone={() => setIntro(false)} />}
    </section>
  );
}
