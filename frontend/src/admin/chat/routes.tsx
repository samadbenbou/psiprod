import { lazy } from "react";
import type { AdminRoute } from "../routes";

const ChatPage = lazy(() => import("./ChatPage"));

/** Live chat inbox (conversations from the website chat widget). FAQ entries use the generic resource editor: RESOURCES.faqs. */
export const CHAT_ROUTES: AdminRoute[] = [{ path: "chat", element: <ChatPage />, section: "inbox", feature: "chat" }];
