import type { ReactNode } from "react";
import type { Section } from "./roles";

/** A page contributed by an admin module (rendered inside the admin shell, lazy-loaded). */
export type AdminRoute = { path: string; element: ReactNode; section: Section; feature?: string };
