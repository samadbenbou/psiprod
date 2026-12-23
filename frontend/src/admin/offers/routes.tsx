import { lazy } from "react";
import type { AdminRoute } from "../routes";

const OrdersPage = lazy(() => import("./OrdersPage"));
const LeadsPage = lazy(() => import("./LeadsPage"));
const CouponsPage = lazy(() => import("./CouponsPage"));
const ReferralsPage = lazy(() => import("./ReferralsPage"));
const PopupPage = lazy(() => import("./PopupPage"));
const CookiesPage = lazy(() => import("./CookiesPage"));

/** Online bookings, leads, coupons, referrals, offer popup and cookie banner. */
export const OFFERS_ROUTES: AdminRoute[] = [
  { path: "orders", element: <OrdersPage />, section: "orders", feature: "offers" },
  { path: "leads", element: <LeadsPage />, section: "marketing", feature: "offers" },
  { path: "coupons", element: <CouponsPage />, section: "marketing", feature: "offers" },
  { path: "referrals", element: <ReferralsPage />, section: "marketing", feature: "offers" },
  { path: "popup", element: <PopupPage />, section: "marketing", feature: "offers" },
  { path: "cookies", element: <CookiesPage />, section: "marketing", feature: "offers" },
];
