/** "Mon compte" card: turn PSI Assistant on or off in this browser. */
import { tr } from "../i18n";
import { Button, Card, Toggle } from "../ui";
import { resetButton, setAssistantEnabled, setAssistantOpen, shortcutLabel, useAssistant } from "./store";

export function AssistantPrefs() {
  const { enabled, hidden, places } = useAssistant();
  return (
    <Card title="PSI Assistant" description="Créez devis, factures, clients et fiches employés à l’écrit, à la voix ou en photographiant une CIN.">
      <Toggle
        checked={enabled && !hidden}
        onChange={(on) => {
          setAssistantEnabled(on);
          if (on) setAssistantOpen(true);
        }}
        label="Afficher l’assistant"
        hint={tr("Bouton rond en bas de l’écran. Raccourci : {key}. Le choix est mémorisé sur ce navigateur ; tout reste faisable à la main.", { key: shortcutLabel() })}
      />
      {enabled && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-fg/60">
          <span>{tr("Le bouton cache quelque chose ? Glissez-le ailleurs avec le doigt ou la souris.")}</span>
          {(places.phone || places.desktop) && (
            <Button size="sm" icon="refresh" onClick={resetButton}>
              {tr("Remettre le bouton à sa place")}
            </Button>
          )}
        </div>
      )}
      <p className="mt-4 text-xs leading-relaxed text-fg/50">
        {tr("Rien n’est enregistré sans votre confirmation. L’IA peut se tromper : vérifiez toujours.")} {tr("Votre demande passe par des services externes : Cloudflare (IA), et Google ou Apple pour la voix.")}
      </p>
    </Card>
  );
}
