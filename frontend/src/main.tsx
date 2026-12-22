import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { SiteProvider } from "./lib/site";
import { surface } from "./lib/surface";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {surface !== "site" ? (
      <App />
    ) : (
      <SiteProvider>
        <App />
      </SiteProvider>
    )}
  </StrictMode>,
);
