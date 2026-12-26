import { Icon } from "../admin/icons";
import { tr } from "../admin/i18n";
import { NotificationsPrompt } from "./NotificationsCard";
import { openUpdate, useUpdate } from "./update";

/** Above the inbox and the admin's first page, in the app: a newer version to install, and notifications that are off. */
export default function AppNotices() {
  const update = useUpdate();
  return (
    <div className="mb-3 space-y-3 empty:hidden">
      {update && (
        // Opens the popup again (UpdatePopup.tsx).
        <button type="button" onClick={openUpdate} className="flex w-full items-center gap-4 rounded-2xl bg-brand p-4 text-start text-white">
          <Icon name="download" className="h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{tr("Nouvelle version {v} disponible", { v: update.version })}</span>
            <span className="block text-sm text-white/85">{tr("Touchez pour l'installer. Vous restez connecté.")}</span>
          </span>
        </button>
      )}
      <NotificationsPrompt />
    </div>
  );
}
