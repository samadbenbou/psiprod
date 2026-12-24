import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { SiteProvider } from "./lib/site";
import { followKeyboard } from "./lib/keyboard";
import { watchMissingFiles } from "./lib/stale";
import { surface } from "./lib/surface";
import "./styles.css";

watchMissingFiles();
followKeyboard();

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
