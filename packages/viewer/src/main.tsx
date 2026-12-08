import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "katex/dist/katex.min.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/components.css";
import "./styles/visuals.css";
import { App } from "./App";
import { installPreviewHook } from "./lib/preview";
import { parseQuery } from "./lib/query";

const query = parseQuery(location.search);
if (query.preview) {
  document.documentElement.setAttribute("data-preview", "");
  installPreviewHook();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
