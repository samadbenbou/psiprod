/** The Ionic components used by the mobile app, one by one: the whole library would double what a phone downloads. */
import { initialize } from "@ionic/core/components";
import { defineCustomElement as content } from "@ionic/core/components/ion-content.js";
import { defineCustomElement as refresher } from "@ionic/core/components/ion-refresher.js";
import { defineCustomElement as refresherContent } from "@ionic/core/components/ion-refresher-content.js";
import { defineCustomElement as tabBar } from "@ionic/core/components/ion-tab-bar.js";
import { defineCustomElement as tabButton } from "@ionic/core/components/ion-tab-button.js";
import "@ionic/core/css/core.css";
import type { DetailedHTMLProps, HTMLAttributes } from "react";

// One look on iPhone and Android, the one of /admin.
initialize({ mode: "ios" });
for (const define of [content, refresher, refresherContent, tabBar, tabButton]) define();

type El<P = object> = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { class?: string } & P;

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "ion-content": El;
      "ion-refresher": El<{ onionRefresh?: (e: CustomEvent<{ complete: () => void }>) => void }>;
      "ion-refresher-content": El;
      "ion-tab-bar": El<{ selectedTab?: string }>;
      "ion-tab-button": El<{ tab: string }>;
    }
  }
}
