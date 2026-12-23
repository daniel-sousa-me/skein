import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { openInitial } from "./initial.js";
import { keepOffline } from "./install.js";
import "./style.css";

void openInitial().then((start) => createRoot(document.getElementById("root")!).render(<App {...start} />));
keepOffline();
