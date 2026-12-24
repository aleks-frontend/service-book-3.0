import React from "react";
import { createPortal } from "react-dom";
import ReactDOM from "react-dom/client";
import * as Sentry from "@sentry/react";
import App from "./App.tsx";
import { AppToaster } from "./components/AppToaster";
import { installFileDrag } from "./lib/fileDrag";
import "./index.css";
import "./i18n";

// No-ops if VITE_SENTRY_DSN is unset.
Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  environment: import.meta.env.MODE,
});

installFileDrag();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    {createPortal(
      <AppToaster />,
      document.getElementById("toasts")!,
    )}
  </React.StrictMode>,
);
