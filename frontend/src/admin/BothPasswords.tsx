import { tr } from "./i18n";
import { Toggle } from "./ui";

/** An address that has a mailbox and an admin account: its new password can be set for both at once. */
export function BothPasswords({ email, of, checked, onChange }: { email: string; /** The other account. */ of: "mail" | "admin"; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="rounded-xl border border-fg/[0.08] p-4">
      <Toggle
        checked={checked}
        onChange={onChange}
        label={tr(of === "admin" ? "Changer aussi le mot de passe de l'admin" : "Changer aussi le mot de passe de la boîte mail")}
        hint={
          email.toLowerCase() === "contact@psiprod.com"
            ? tr("Attention : toutes les personnes qui utilisent contact@psiprod.com pourront alors entrer dans l'admin.")
            : tr("{email} a une boîte mail et un compte admin : un seul mot de passe pour les deux.", { email })
        }
      />
    </div>
  );
}
/** contact@ is shared: there, an administrator has to ask for it. */
export const bothByDefault = (email: string) => email.toLowerCase() !== "contact@psiprod.com";
