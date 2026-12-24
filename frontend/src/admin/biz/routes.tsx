import { lazy, type ComponentType } from "react";
import { Navigate } from "react-router";
import type { AdminRoute } from "../routes";
import type { DocType } from "./types";

/** Lazy-load a named export, so each page of the module is its own chunk. */
const named = <P extends object>(load: () => Promise<Record<string, unknown>>, key: string) => lazy(() => load().then((m) => ({ default: m[key] as ComponentType<P> })));

const DocumentList = named<{ type: DocType }>(() => import("./DocumentList"), "DocumentList");
const DocumentForm = named<{ type: DocType }>(() => import("./DocumentForm"), "DocumentForm");
const DocumentPage = named<{ type: DocType }>(() => import("./DocumentPage"), "DocumentPage");
const PartiesPage = named<{ kind: "clients" | "suppliers" }>(() => import("./PartiesPage"), "PartiesPage");
const PartyDetail = named<{ kind: "clients" | "suppliers" }>(() => import("./PartiesPage"), "PartyDetail");
const CatalogPage = named<object>(() => import("./CatalogPage"), "CatalogPage");
const StockPage = named<object>(() => import("./CatalogPage"), "StockPage");
const StaffPage = named<object>(() => import("./StaffPage"), "StaffPage");
const ExpensesPage = named<object>(() => import("./ExpensesPage"), "ExpensesPage");
const PaymentsPage = named<object>(() => import("./PaymentsPage"), "PaymentsPage");
const SettingsPage = named<object>(() => import("./SettingsPage"), "SettingsPage");
const ContractList = named<object>(() => import("./ContractList"), "ContractList");
const ContractForm = named<object>(() => import("./ContractForm"), "ContractForm");
const ContractPage = named<object>(() => import("./ContractPage"), "ContractPage");
const HrDocumentsPage = named<object>(() => import("../hr/HrDocumentsPage"), "HrDocumentsPage");
const HrDocumentEditor = named<object>(() => import("../hr/HrDocumentEditor"), "HrDocumentEditor");

const DOC_PATHS: [DocType, string][] = [
  ["quote", "sales/quotes"],
  ["invoice", "sales/invoices"],
  ["credit", "sales/credit-notes"],
  ["delivery", "sales/delivery-notes"],
  ["purchase", "purchases/orders"],
];

const biz = (path: string, element: AdminRoute["element"], section: AdminRoute["section"] = "biz"): AdminRoute => ({ path, element, section, feature: "biz" });

/** Commercial module pages (paths are relative to /admin). Keyed elements so switching type remounts state. */
export const BIZ_ROUTES: AdminRoute[] = [
  ...DOC_PATHS.flatMap(([type, p]) => [
    biz(p, <DocumentList key={`l-${type}`} type={type} />),
    biz(`${p}/new`, <DocumentForm key={`n-${type}`} type={type} />),
    biz(`${p}/:id`, <DocumentPage key={`v-${type}`} type={type} />),
    biz(`${p}/:id/edit`, <DocumentForm key={`e-${type}`} type={type} />),
  ]),
  biz("sales/clients", <PartiesPage key="clients" kind="clients" />),
  biz("sales/clients/:id", <PartyDetail key="client" kind="clients" />),
  biz("purchases/suppliers", <PartiesPage key="suppliers" kind="suppliers" />),
  biz("purchases/suppliers/:id", <PartyDetail key="supplier" kind="suppliers" />),
  biz("sales/payments", <PaymentsPage />),
  biz("purchases/expenses", <ExpensesPage />),
  biz("catalog", <CatalogPage />, "stock"),
  biz("stock", <StockPage />, "stock"),
  biz("staff", <StaffPage />, "staff"),
  // Now part of the dashboard page; old links still arrive.
  biz("statistics", <Navigate to="/admin#statistics" replace />, "reports"),
  biz("business-settings", <SettingsPage />, "bizsettings"),
  biz("sales/contracts", <ContractList />),
  biz("sales/contracts/new", <ContractForm key="contract-new" />),
  biz("sales/contracts/:id", <ContractPage />),
  biz("sales/contracts/:id/edit", <ContractForm key="contract-edit" />),
  biz("hr-documents", <HrDocumentsPage />, "staff"),
  biz("hr-documents/new", <HrDocumentEditor key="hr-doc" />, "staff"),
  biz("hr-documents/:id", <HrDocumentEditor key="hr-doc" />, "staff"),
];
