import { lazy } from "react";
import type { AdminRoute } from "../routes";

const OverviewPage = lazy(() => import("./OverviewPage"));
const EntriesPage = lazy(() => import("./EntriesPage"));
const LedgerPage = lazy(() => import("./LedgerPage"));
const VatPage = lazy(() => import("./VatPage"));
const VatReturnPage = lazy(() => import("./VatReturnPage"));
const StatementsPage = lazy(() => import("./StatementsPage"));
const ClosingsPage = lazy(() => import("./ClosingsPage"));
const LiassePage = lazy(() => import("./LiassePage"));
const PayrollPage = lazy(() => import("./PayrollPage"));
const BankPage = lazy(() => import("./BankPage"));
const SettingsPage = lazy(() => import("./SettingsPage"));

const page = (path: string, element: AdminRoute["element"]): AdminRoute => ({ path, element, section: "accounting", feature: "accounting" });

/** Accounting (Comptabilité): the books made from the commercial module, for the accountant. */
export const ACCOUNTING_ROUTES: AdminRoute[] = [
  page("accounting", <OverviewPage />),
  page("accounting/entries", <EntriesPage />),
  page("accounting/ledger", <LedgerPage />),
  page("accounting/vat", <VatPage />),
  page("accounting/vat/:period", <VatReturnPage />),
  page("accounting/statements", <StatementsPage />),
  page("accounting/liasse", <LiassePage />),
  page("accounting/payroll", <PayrollPage />),
  page("accounting/bank", <BankPage />),
  page("accounting/closings", <ClosingsPage />),
  page("accounting/settings", <SettingsPage />),
];
