import { createRoot } from "react-dom/client";
import { initOpenUIObservability } from "./lib/openuiObservability";
import App from "./App.tsx";
import "./index.css";

initOpenUIObservability();

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

createRoot(document.getElementById("root")!).render(<App />);
