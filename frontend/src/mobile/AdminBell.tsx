import { useMemo } from "react";
import { AdminCtx, type AdminCtxValue } from "../admin/context";
import { NotificationBell, NotificationsProvider } from "../admin/notifications";
import { can } from "../admin/roles";
import type { MyAdmin } from "../lib/my-admin";

/** The bell of the admin, in the phone header of a page that is not part of it. */
export function AdminBell({ me }: { me: MyAdmin }) {
  const ctx = useMemo<AdminCtxValue>(
    () => ({
      user: me.user,
      setUser: () => {},
      unread: 0,
      refreshStats: () => {},
      logout: async () => {},
      features: me.features,
      can: (s) => can(me.user.role, s),
      has: (f) => !f || me.features.includes(f),
    }),
    [me],
  );
  return (
    <AdminCtx.Provider value={ctx}>
      <NotificationsProvider>
        <NotificationBell compact />
      </NotificationsProvider>
    </AdminCtx.Provider>
  );
}
