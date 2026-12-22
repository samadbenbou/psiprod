import { lazy } from "react";
import type { AdminRoute } from "../routes";

const MeetingsPage = lazy(() => import("./MeetingsPage").then((m) => ({ default: m.MeetingsPage })));

/** Client meetings of the team calendar (calendar.psiprod.com), booking links included. */
export const CALENDAR_ROUTES: AdminRoute[] = [{ path: "meetings", element: <MeetingsPage />, section: "biz", feature: "calendar" }];
