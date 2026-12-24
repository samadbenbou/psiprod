import { lazy } from "react";
import { Navigate } from "react-router";
import type { AdminRoute } from "../routes";

const LibraryPage = lazy(() => import("./LibraryPage"));
const EditorPage = lazy(() => import("./EditorPage"));
const AnalyticsPage = lazy(() => import("./AnalyticsPage"));

/** QR codes studio: generator, dynamic codes, scan analytics (section "marketing"). */
export const QR_ROUTES: AdminRoute[] = [
  { path: "qr", element: <LibraryPage />, section: "marketing", feature: "qr" },
  { path: "qr/new", element: <EditorPage />, section: "marketing", feature: "qr" },
  { path: "qr/analytics", element: <AnalyticsPage />, section: "marketing", feature: "qr" },
  { path: "qr/badges", element: <Navigate to="/admin/qr" replace />, section: "marketing", feature: "qr" },
  { path: "qr/:id", element: <EditorPage />, section: "marketing", feature: "qr" },
  { path: "qr/:id/analytics", element: <AnalyticsPage />, section: "marketing", feature: "qr" },
];
