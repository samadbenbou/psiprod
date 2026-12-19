import { createContext, useContext } from "react";
import type { Section } from "./roles";

export type AdminUser = { id: number; name: string; email: string; role?: string; avatar?: string; last_login_at?: string | null };

export type AdminCtxValue = {
  user: AdminUser | null;
  setUser: (u: AdminUser | null) => void;
  unread: number;
  refreshStats: () => void;
  logout: () => Promise<void>;
  /** Modules implemented by the API (Vercel/Node: biz, careers, analytics, marketing, seo, roles; PHP: none). */
  features: string[];
  /** Can the signed-in user use this section? */
  can: (section: Section) => boolean;
  /** Is this module available on this back end? */
  has: (feature?: string) => boolean;
};

export const AdminCtx = createContext<AdminCtxValue | null>(null);

export function useAdmin() {
  const ctx = useContext(AdminCtx);
  if (!ctx) throw new Error("AdminCtx missing");
  return ctx;
}
