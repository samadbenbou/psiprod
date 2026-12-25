import { lazy } from "react";
import type { AdminRoute } from "../routes";

const SocialPage = lazy(() => import("./SocialPage"));
const ComposePage = lazy(() => import("./ComposePage"));
const ConnectPage = lazy(() => import("./ConnectPage"));

/** Social networks: posts, calendar, results and accounts. */
export const SOCIAL_ROUTES: AdminRoute[] = [
  { path: "social", element: <SocialPage />, section: "social", feature: "social" },
  { path: "social/connect", element: <ConnectPage />, section: "socialaccounts", feature: "social" },
  { path: "social/:id", element: <ComposePage />, section: "social", feature: "social" },
];
