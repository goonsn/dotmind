import "@fontsource-variable/inter-tight";
import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import { start } from "./store.ts";
import "./style.css";

if (window.desktop) document.documentElement.classList.add("desktop");
start();
createRoot(document.getElementById("root")!).render(<App />);
