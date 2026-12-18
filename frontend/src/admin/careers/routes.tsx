import { lazy } from "react";
import type { AdminRoute } from "../routes";

const ApplicationsPage = lazy(() => import("./ApplicationsPage"));
const StudioPage = lazy(() => import("./StudioPage"));

/** Careers module pages (job openings use the generic resource editor: RESOURCES.jobs). */
export const CAREERS_ROUTES: AdminRoute[] = [
  { path: "applications", element: <ApplicationsPage />, section: "careers", feature: "careers" },
  { path: "studio", element: <StudioPage />, section: "content", feature: "careers" },
];
