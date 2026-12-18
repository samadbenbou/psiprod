import { lazy } from "react";
import type { AdminRoute } from "../routes";

const AnalyticsPage = lazy(() => import("./AnalyticsPage"));
const SeoPage = lazy(() => import("./SeoPage"));
const MarketingPage = lazy(() => import("./MarketingPage"));
const SubscribersPage = lazy(() => import("./SubscribersPage"));

/** Marketing, SEO & analytics pages. */
export const MARKETING_ROUTES: AdminRoute[] = [
  { path: "analytics", element: <AnalyticsPage />, section: "analytics", feature: "analytics" },
  { path: "seo", element: <SeoPage />, section: "marketing", feature: "seo" },
  { path: "marketing", element: <MarketingPage />, section: "marketing", feature: "marketing" },
  { path: "subscribers", element: <SubscribersPage />, section: "marketing", feature: "marketing" },
];
