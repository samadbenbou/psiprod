import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { SiteProvider } from "./lib/site";
import "./styles.css";

const path = window.location.pathname;
const isAdmin = path === "/admin" || path.startsWith("/admin/") || path.startsWith("/doc/");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isAdmin ? (
      <App />
    ) : (
      <SiteProvider>
        <App />
      </SiteProvider>
    )}
  </StrictMode>,
);
