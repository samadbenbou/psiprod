import React, { lazy, Suspense, useEffect } from "react";
import { createBrowserRouter, RouterProvider, useLocation, type RouteObject } from "react-router";
import { PageError } from "./components/PageError";
import { SiteLayout } from "./components/SiteLayout";
import Home from "./pages/Home";
import About from "./pages/About";
import Services from "./pages/Services";
import ServiceDetail from "./pages/ServiceDetail";
import Works from "./pages/Works";
import WorkDetail from "./pages/WorkDetail";
import Clients from "./pages/Clients";
import Contact from "./pages/Contact";
import NotFound from "./pages/NotFound";
import Productions, { ProductionDetail } from "./pages/Productions";
import Artists from "./pages/Artists";
import Blog, { BlogPost } from "./pages/Blog";
import CustomPage from "./pages/CustomPage";
import { inApp } from "./lib/app-mode";
import { movePages } from "./lib/page-move";
import { RingWatch } from "./lib/RingWatch";
import { surface, surfaceOf } from "./lib/surface";

const loadMail = () => import("./webmail/WebmailApp");
const loadCalendar = () => import("./calendar/CalendarApp");
const AdminApp = lazy(() => import("./admin/AdminApp"));
const WebmailApp = lazy(loadMail);
const CalendarApp = lazy(loadCalendar);
const MobileShell = lazy(() => import("./mobile/MobileShell"));
const MobileHome = lazy(() => import("./mobile/Home"));
const TeamChat = lazy(() => import("./teamchat/TeamChat"));
const MeetHome = lazy(() => import("./meet/Home"));
const MeetReport = lazy(() => import("./meet/Home").then((m) => ({ default: m.ReportPage })));
const Meeting = lazy(() => import("./meet/Meeting"));
const DownloadPage = lazy(() => import("./mobile/DownloadPage"));
const BookPage = lazy(() => import("./calendar/BookPage").then((m) => ({ default: m.BookPage })));
const ManageBooking = lazy(() => import("./calendar/BookPage").then((m) => ({ default: m.ManageBooking })));
const RsvpPage = lazy(() => import("./calendar/BookPage").then((m) => ({ default: m.RsvpPage })));
const SharedDocument = lazy(() => import("./pages/SharedDocument"));
const Careers = lazy(() => import("./pages/Careers"));
const JobDetail = lazy(() => import("./pages/Careers").then((m) => ({ default: m.JobDetail })));
const Team = lazy(() => import("./pages/Team"));
const Order = lazy(() => import("./pages/Order"));
const Support = lazy(() => import("./pages/Support"));

const lazyPage = (el: React.ReactNode) => <Suspense fallback={<div className="min-h-screen" />}>{el}</Suspense>;

/** Mail and Calendar in one page: switching between them never reloads it. */
function Suite() {
  const calendar = surfaceOf(window.location.hostname, useLocation().pathname) === "calendar";
  // The other app is fetched in advance, so that switching to it is immediate.
  useEffect(() => {
    const timer = window.setTimeout(() => void (calendar ? loadMail() : loadCalendar()).catch(() => {}), 1500);
    return () => window.clearTimeout(timer);
  }, [calendar]);
  return calendar ? <CalendarApp /> : <WebmailApp />;
}

/** Mail and Calendar, to a page of the admin (links of the assistant): the admin has its own router, so the page is loaded again. */
function ToAdmin() {
  const admin = surfaceOf(window.location.hostname, window.location.pathname) === "admin";
  useEffect(() => {
    if (admin) window.location.reload();
  }, [admin]);
  return admin ? <div className="min-h-screen" /> : <Suite />;
}

/** Every router shows our own error page, never the developer screen of React Router. */
const routerOf = (routes: RouteObject[]) => createBrowserRouter([{ errorElement: <PageError />, children: routes }]);

// The admin panel gets its own router: otherwise public routes such as /:lang/clients
// would outrank /admin/* for URLs like /admin/clients.
const createRouter = () =>
  inApp && ["app", "admin", "mail", "calendar", "chat"].includes(surface)
    ? // Mobile app: everything in one router, under one tab bar.
      routerOf([
        {
          element: lazyPage(<MobileShell />),
          children: [
            { path: "/app/*", element: lazyPage(<MobileHome />) },
            { path: "/admin/*", element: lazyPage(<AdminApp />) },
            { path: "/chat/*", element: lazyPage(<TeamChat />) },
            { path: "/*", element: lazyPage(<Suite />) },
          ],
        },
      ])
    : surface === "calendar" || surface === "mail" || surface === "chat"
    ? routerOf([
        { path: "/admin/*", element: lazyPage(<ToAdmin />) },
        { path: "/chat/*", element: lazyPage(<TeamChat />) },
        { path: "/*", element: lazyPage(<Suite />) },
      ])
    : surface === "download"
    ? routerOf([{ path: "*", element: lazyPage(<DownloadPage />) }])
    : surface === "meet"
    ? // Video meetings, in the app too: a page of its own, without the tab bar.
      routerOf([
        { path: "/meet", element: lazyPage(<MeetHome />) },
        { path: "/meet/:code", element: lazyPage(<Meeting />) },
        { path: "/meet/:code/report", element: lazyPage(<MeetReport />) },
      ])
    : surface === "booking"
    ? routerOf([
        { path: "/book/:slug", element: lazyPage(<BookPage />) },
        { path: "/booking/:token", element: lazyPage(<ManageBooking />) },
        { path: "/rsvp/:token", element: lazyPage(<RsvpPage />) },
        { path: "*", element: lazyPage(<BookPage />) },
      ])
    : surface === "admin"
    ? routerOf([
        {
          path: "/admin/*",
          element: (
            <Suspense fallback={<div className="grid min-h-screen place-items-center bg-[#f4f4f5] text-ink">…</div>}>
              <AdminApp />
            </Suspense>
          ),
        },
      ])
    : surface === "doc"
    ? routerOf([{ path: "/doc/:token", element: lazyPage(<SharedDocument />) }])
    : routerOf([
        { path: "/", element: <SiteLayout /> },
        {
          path: "/:lang",
          element: <SiteLayout />,
          children: [
            { index: true, element: <Home /> },
            { path: "about", element: <About /> },
            { path: "team", element: lazyPage(<Team />) },
            { path: "careers", element: lazyPage(<Careers />) },
            { path: "careers/:slug", element: lazyPage(<JobDetail />) },
            { path: "services", element: <Services /> },
            { path: "services/:slug", element: <ServiceDetail /> },
            { path: "works", element: <Works /> },
            { path: "works/:slug", element: <WorkDetail /> },
            { path: "clients", element: <Clients /> },
            { path: "contact", element: <Contact /> },
            { path: "order", element: lazyPage(<Order />) },
            { path: "support", element: lazyPage(<Support />) },
            { path: "productions", element: <Productions /> },
            { path: "productions/:slug", element: <ProductionDetail /> },
            { path: "artists", element: <Artists /> },
            { path: "blog", element: <Blog /> },
            { path: "blog/:slug", element: <BlogPost /> },
            { path: ":page", element: <CustomPage /> },
            { path: "*", element: <NotFound /> },
          ],
        },
      ]);

// The apps move from screen to screen; the website has its own way.
const team = ["app", "admin", "mail", "calendar", "chat"].includes(surface);
const router = team ? movePages(createRouter) : createRouter();

export default function App() {
  return (
    <>
      <RouterProvider router={router} />
      {team && <RingWatch />}
    </>
  );
}
