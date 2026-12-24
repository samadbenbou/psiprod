import { Suspense, lazy, useLayoutEffect, useMemo } from "react";
import { AdminCtx, type AdminCtxValue } from "../admin/context";
import { borrowUiLang, useUiLang, type UiLang } from "../admin/i18n";
import { can } from "../admin/roles";
import { FeedbackProvider } from "../admin/ui";
import { OptionalPart } from "../components/PageError";
import { setMyAdmin, useMyAdmin } from "../lib/my-admin";

const AssistantPanel = lazy(() => import("../admin/assistant/AssistantPanel"));

/**
 * PSI Assistant on every screen of the app, and in Mail and Calendar on the web, for who is signed in to the admin.
 * It stays open from one tab to another. `lang`: language of the page around it, when it is not the one of the admin.
 */
export function AppAssistant({ lang: around }: { lang?: UiLang }) {
  useLayoutEffect(() => {
    if (around) borrowUiLang(around);
  }, [around]);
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
