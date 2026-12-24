/** "Mon compte" card: turn PSI Assistant on or off in this browser. */
import { tr } from "../i18n";
import { Card, Toggle } from "../ui";
import { setAssistantEnabled, setAssistantOpen, shortcutLabel, useAssistant } from "./store";

export function AssistantPrefs() {
  const { enabled } = useAssistant();
  return (
    <Card title="PSI Assistant" description="Créez devis, factures, clients et fiches employés à l’écrit, à la voix ou en photographiant une CIN.">
      <Toggle
        checked={enabled}
        onChange={(on) => {
          setAssistantEnabled(on);
          if (on) setAssistantOpen(true);
        }}
        label="Afficher l’assistant"
        hint={tr("Bouton en haut de l’écran, à côté des notifications. Raccourci : {key}. Le choix est mémorisé sur ce navigateur ; tout reste faisable à la main.", { key: shortcutLabel() })}
      />
      <p className="mt-4 text-xs leading-relaxed text-fg/50">
        {tr("Rien n’est enregistré sans votre confirmation. L’IA peut se tromper : vérifiez toujours.")} {tr("Votre demande passe par des services externes : Cloudflare (IA), et Google ou Apple pour la voix.")}
      </p>
    </Card>
  );
}
