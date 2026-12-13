import { createRoot } from "react-dom/client";
import { initOpenUIObservability } from "./lib/openuiObservability";
import App from "./App.tsx";
import "./index.css";

initOpenUIObservability();

createRoot(document.getElementById("root")!).render(<App />);
