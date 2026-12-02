import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { registerPwa, watchPwaInstall } from "./pwa";
import "./base.css";
import "../../styles.css";
import "../../ui.css";
import "./react.css";
watchPwaInstall();
registerPwa();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
