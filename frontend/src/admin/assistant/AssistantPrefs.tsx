/** "Mon compte" card: turn the floating AI assistant on or off in this browser. */
import { tr } from "../i18n";
import { Card, Toggle } from "../ui";
import { setAssistantEnabled, setAssistantOpen, shortcutLabel, useAssistant } from "./store";

export function AssistantPrefs() {
  const { enabled } = useAssistant();
  return (
    <Card title="Assistant IA" description="Créez devis, factures, clients et fiches employés à l’écrit, à la voix ou en photographiant une CIN.">
      <Toggle
        checked={enabled}
        onChange={(on) => {
          setAssistantEnabled(on);
          if (on) setAssistantOpen(true);
        }}
        label="Afficher l’assistant"
        hint={tr("Bouton rond en bas de l’écran. Raccourci : {key}. Le choix est mémorisé sur ce navigateur ; tout reste faisable à la main.", { key: shortcutLabel() })}
      />
    </Card>
  );
}
