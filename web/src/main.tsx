import "@fontsource-variable/inter-tight";
import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import { PHONE } from "./device.ts";
import "./phone.tsx";
import { start } from "./store.ts";
import "./style.css";
import "./phone.css";

if (window.desktop && !PHONE) document.documentElement.classList.add("desktop");
start();
createRoot(document.getElementById("root")!).render(<App />);
