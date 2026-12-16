import { createContext, useContext } from "react";

export type AdminUser = { id: number; name: string; email: string; role?: string };

export type AdminCtxValue = {
  user: AdminUser | null;
  setUser: (u: AdminUser | null) => void;
  unread: number;
  refreshStats: () => void;
  logout: () => Promise<void>;
};

export const AdminCtx = createContext<AdminCtxValue | null>(null);

export function useAdmin() {
  const ctx = useContext(AdminCtx);
  if (!ctx) throw new Error("AdminCtx missing");
  return ctx;
}
