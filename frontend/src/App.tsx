import { lazy, Suspense } from "react";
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

const AdminApp = lazy(() => import("./admin/AdminApp"));

const isAdminPath = (p: string) => p === "/admin" || p.startsWith("/admin/");

// The admin panel gets its own router: otherwise public routes such as /:lang/clients
// would outrank /admin/* for URLs like /admin/clients.
const createRouter = () =>
  isAdminPath(window.location.pathname)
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
    : createBrowserRouter([
        { path: "/", element: <SiteLayout /> },
        {
          path: "/:lang",
          element: <SiteLayout />,
          children: [
            { index: true, element: <Home /> },
            { path: "about", element: <About /> },
            { path: "services", element: <Services /> },
            { path: "services/:slug", element: <ServiceDetail /> },
            { path: "works", element: <Works /> },
            { path: "works/:slug", element: <WorkDetail /> },
            { path: "clients", element: <Clients /> },
            { path: "contact", element: <Contact /> },
            { path: "*", element: <NotFound /> },
          ],
        },
      ]);

const router = createRouter();

export default function App() {
  return <RouterProvider router={router} />;
}
