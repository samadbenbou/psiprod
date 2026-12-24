import { Suspense, lazy, useMemo } from "react";
import { AdminCtx, type AdminCtxValue } from "../admin/context";
import { useUiLang } from "../admin/i18n";
import { can } from "../admin/roles";
import { FeedbackProvider } from "../admin/ui";
import { OptionalPart } from "../components/PageError";
import { setMyAdmin, useMyAdmin } from "../lib/my-admin";

const AssistantPanel = lazy(() => import("../admin/assistant/AssistantPanel"));

/** PSI Assistant on every screen of the app, for who is signed in to the admin. It stays open from one tab to another. */
export function AppAssistant() {
  const lang = useUiLang();
  const me = useMyAdmin();
  const ctx = useMemo<AdminCtxValue | null>(
    () =>
      me && {
        user: me.user,
        setUser: () => {},
        unread: 0,
        refreshStats: () => {},
        logout: async () => {},
        features: me.features,
        can: (s) => can(me.user.role, s),
        has: (f) => !f || me.features.includes(f),
      },
    [me],
  );
  if (!ctx?.has("assistant")) return null;
  return (
    <AdminCtx.Provider value={ctx}>
      <FeedbackProvider key={lang} onUnauthorized={() => setMyAdmin(null)}>
        <Suspense fallback={null}>
          <OptionalPart>
            <AssistantPanel />
          </OptionalPart>
        </Suspense>
      </FeedbackProvider>
    </AdminCtx.Provider>
  );
}
