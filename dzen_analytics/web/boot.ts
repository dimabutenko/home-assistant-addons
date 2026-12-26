// Entry point: the storage is loaded first, then the application.
import { initStorage } from "./lib/serverStorage";

initStorage().then(
  () => import("./main"),
  (error: unknown) => {
    const root = document.getElementById("root")!;
    root.textContent = `The add-on storage is unavailable: ${error instanceof Error ? error.message : error}. `
      + "Reload the page.";
    root.style.cssText = "padding:24px;font:16px system-ui,sans-serif";
  },
);
