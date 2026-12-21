import React, { lazy, Suspense } from "react";
import { createBrowserRouter, RouterProvider } from "react-router";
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

const AdminApp = lazy(() => import("./admin/AdminApp"));
const WebmailApp = lazy(() => import("./webmail/WebmailApp"));
const SharedDocument = lazy(() => import("./pages/SharedDocument"));
const Careers = lazy(() => import("./pages/Careers"));
const JobDetail = lazy(() => import("./pages/Careers").then((m) => ({ default: m.JobDetail })));
const Team = lazy(() => import("./pages/Team"));

const isAdminPath = (p: string) => p === "/admin" || p.startsWith("/admin/");
export const isDocPath = (p: string) => p.startsWith("/doc/");
const isMailHost = () => window.location.hostname.toLowerCase().startsWith("mail.");
const isWebmailPath = (p: string) => p === "/mail" || p.startsWith("/mail/") || p === "/webmail" || p.startsWith("/webmail/");
const lazyPage = (el: React.ReactNode) => <Suspense fallback={<div className="min-h-screen" />}>{el}</Suspense>;

// The admin panel gets its own router: otherwise public routes such as /:lang/clients
// would outrank /admin/* for URLs like /admin/clients.
const createRouter = () =>
  isMailHost() || isWebmailPath(window.location.pathname)
    ? createBrowserRouter([
        {
          path: "/*",
          element: (
            <Suspense fallback={<div className="grid min-h-screen place-items-center bg-[#f4f4f5] text-ink">…</div>}>
              <WebmailApp />
            </Suspense>
          ),
        },
      ])
    : isAdminPath(window.location.pathname)
    ? createBrowserRouter([
        {
          path: "/admin/*",
          element: (
            <Suspense fallback={<div className="grid min-h-screen place-items-center bg-[#f4f4f5] text-ink">…</div>}>
              <AdminApp />
            </Suspense>
          ),
        },
      ])
    : isDocPath(window.location.pathname)
    ? createBrowserRouter([{ path: "/doc/:token", element: lazyPage(<SharedDocument />) }])
    : createBrowserRouter([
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

const router = createRouter();

export default function App() {
  return <RouterProvider router={router} />;
}
