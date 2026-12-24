import { lazy } from "react";
import type { AdminRoute } from "../routes";

const ChatPage = lazy(() => import("./ChatPage"));
const TicketsPage = lazy(() => import("./TicketsPage"));

/** Live chat inbox (conversations from the website chat widget) and complaints sent from /<lang>/support. FAQ entries use the generic resource editor: RESOURCES.faqs. */
export const CHAT_ROUTES: AdminRoute[] = [
  { path: "chat", element: <ChatPage />, section: "inbox", feature: "chat" },
  { path: "tickets", element: <TicketsPage />, section: "tickets", feature: "tickets" },
];
