import { useEffect, useState } from "react";
import { Dialog } from "./Dialog";

/** What Chrome, Edge and Samsung Internet send when the app can be installed. Safari and Firefox have nothing like it, so there we explain how. */
type InstallPrompt = Event & { prompt: () => Promise<{ outcome: "accepted" | "dismissed" }> };
declare global {
  interface Window { installPrompt?: InstallPrompt | null }
}

/** Runs in the page's head, because the browser can send its prompt before React has started. */
export const installScript = `addEventListener("beforeinstallprompt",function(e){window.installPrompt=e});addEventListener("appinstalled",function(){window.installPrompt=null})`;

/** Opened from its own icon, rather than in a browser tab. */
export const isInstalled = () =>
  matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

type Device = "ios" | "android" | "computer";
function device(): Device {
  // iPads say they're Macs, but no Mac has a touchscreen
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(navigator.userAgent) ? "android" : "computer";
}

/** Shows the browser's own install prompt. False if there isn't one, so the steps are needed. */
export async function promptInstall() {
  const saved = window.installPrompt;
  if (!saved) return false;
  // each one only works once
  window.installPrompt = null;
  try {
    await saved.prompt();
    return true;
  } catch {
    return false;
  }
}

const IOS = (
  <ol className="plain">
    <li>Open this page in Safari.</li>
    <li>Tap the Share button, a square with an arrow pointing up. If you can't see it, tap the three dots first.</li>
    <li>Scroll down and tap <strong>Add to Home Screen</strong>. It may be under <strong>View More</strong>.</li>
    <li>If there's an <strong>Open as Web App</strong> switch, leave it on, then tap <strong>Add</strong>.</li>
  </ol>
);
const ANDROID = (
  <ol className="plain">
    <li>Open this page in Chrome.</li>
    <li>Tap the three dots at the top right.</li>
    <li>Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>, and follow the steps.</li>
  </ol>
);

/** How to put the app on a phone's home screen, for the phone it's opened on (both kinds on a computer). */
export function InstallSteps({ onClose }: { onClose: () => void }) {
  const [on, setOn] = useState<Device | null>(null);
  useEffect(() => setOn(device()), []);
  return (
    <Dialog label="Install the app" onClose={onClose}>
      {(close) => (
        <div className="stack">
          <div className="split">
            <h2>Install the app</h2>
            <button type="button" className="small secondary" onClick={close}>Done</button>
          </div>
          <p>Put Budget for Your Belly on your home screen, and it opens full screen like any other app.</p>
          {on === "ios" && IOS}
          {on === "android" && ANDROID}
          {on === "computer" && (
            <>
              <p>Open this website on your phone, then follow the steps for it.</p>
              <section><h3>iPhone or iPad</h3>{IOS}</section>
              <section><h3>Android</h3>{ANDROID}</section>
            </>
          )}
          <p className="muted small">You may need to sign in again the first time you open it. Your shopping list works without the internet, once you've opened the app with it. Everything else needs it.</p>
        </div>
      )}
    </Dialog>
  );
}

/** Keeps the phone's status bar the colour of the top bar, whichever theme is on, and starts the service worker (public/sw.js). `keepOffline`
 * has it save the offline shopping list page, which is only any use to someone signed in. */
export function useAppShell(keepOffline = false) {
  useEffect(() => {
    const paint = () => {
      const bar = document.querySelector(".topbar");
      if (!bar) return;
      const colour = getComputedStyle(bar).backgroundColor;
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", colour));
    };
    paint();
    const themes = new MutationObserver(paint);
    themes.observe(document.documentElement, { attributeFilter: ["data-theme", "data-light", "data-dark"] });
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", paint);
    // not in development, where it would only get in the way
    if (import.meta.env.PROD) navigator.serviceWorker?.register("/sw.js").catch(() => {});
    return () => {
      themes.disconnect();
      mq.removeEventListener("change", paint);
    };
  }, []);
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!import.meta.env.PROD || !sw || !keepOffline) return;
    const save = () => void sw.ready.then((r) => r.active?.postMessage("save-offline"));
    save();
    // a new service worker took over
    sw.addEventListener("controllerchange", save);
    return () => sw.removeEventListener("controllerchange", save);
  }, [keepOffline]);
}
