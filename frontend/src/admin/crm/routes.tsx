import { lazy } from "react";
import type { AdminRoute } from "../routes";

const PipelinePage = lazy(() => import("./PipelinePage"));
const DealPage = lazy(() => import("./DealPage"));
const ContactsPage = lazy(() => import("./ContactsPage"));
const ContactPage = lazy(() => import("./ContactPage"));
const CompaniesPage = lazy(() => import("./CompaniesPage"));
const FollowupsPage = lazy(() => import("./FollowupsPage"));
const ReportsPage = lazy(() => import("./ReportsPage"));

/** CRM: pipeline of deals, contacts, companies, follow-ups and reports. */
export const CRM_ROUTES: AdminRoute[] = [
  { path: "crm", element: <PipelinePage />, section: "crm", feature: "crm" },
  { path: "crm/deals/:id", element: <DealPage />, section: "crm", feature: "crm" },
  { path: "crm/contacts", element: <ContactsPage />, section: "crm", feature: "crm" },
  { path: "crm/contacts/:id", element: <ContactPage />, section: "crm", feature: "crm" },
  { path: "crm/companies", element: <CompaniesPage />, section: "crm", feature: "crm" },
  { path: "crm/followups", element: <FollowupsPage />, section: "crm", feature: "crm" },
  { path: "crm/reports", element: <ReportsPage />, section: "crm", feature: "crm" },
];
