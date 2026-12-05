import { Capacitor } from "@capacitor/core";
import { db, getLocalCounts } from "./db";
import { renderApp } from "./app";
import "./styles.css";

async function start() {
  await db.open();
  renderApp({
    platform: Capacitor.getPlatform(),
    refreshCounts: getLocalCounts
  });
}

start().catch((error: unknown) => {
  console.error("App startup failed", error);
  const root = document.querySelector<HTMLDivElement>("#app");
  if (root) root.textContent = "تعذر تشغيل التطبيق. يرجى إعادة فتحه.";
});