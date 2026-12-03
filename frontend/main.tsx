import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { registerPwa, watchPwaInstall } from "./lib/pwa";
import "./styles/base.css";
import "./styles/styles.css";
import "./styles/ui.css";
import "./styles/react.css";
watchPwaInstall();
registerPwa();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
