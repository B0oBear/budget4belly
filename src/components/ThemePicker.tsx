import { useState } from "react";
import { type Mode, THEMES } from "../lib/themes";
import { Dialog } from "./Dialog";
import { isDark, saveMode } from "./ui";

const chosen = (mode: Mode) => document.documentElement.dataset[mode] ?? THEMES[mode][0].id;

/** Picks this device's light and dark colour themes. A click shows the theme straight away, switching between light and dark if it has to. */
export function ThemePicker({ onClose }: { onClose: () => void }) {
  const [picked, setPicked] = useState(() => ({ light: chosen("light"), dark: chosen("dark") }));
  function pick(mode: Mode, id: string) {
    const isDefault = id === THEMES[mode][0].id;
    const { dataset } = document.documentElement;
    if (isDefault) delete dataset[mode];
    else dataset[mode] = id;
    setPicked({ ...picked, [mode]: id });
    try {
      if (isDefault) localStorage.removeItem(`theme-${mode}`);
      else localStorage.setItem(`theme-${mode}`, id);
    } catch {
      // storage blocked: the choice lasts until the page is closed
    }
    // left alone when it's right already, so it can still follow the device
    if (isDark() !== (mode === "dark")) saveMode(mode);
  }
  return (
    <Dialog label="Colour themes" onClose={onClose}>
      {(close) => (
        <>
          <div className="split">
            <h2>Colour themes</h2>
            <button type="button" className="small secondary" onClick={close}>Done</button>
          </div>
          <p className="muted small">Pick one for light mode and one for dark mode. They're saved on this device.</p>
          {(["light", "dark"] as const).map((mode) => (
            <section key={mode} aria-label={mode === "light" ? "Light themes" : "Dark themes"}>
              <h3>{mode === "light" ? "Light" : "Dark"}</h3>
              <div className="themes">
                {THEMES[mode].map((t) => (
                  <button key={t.id} type="button" className="theme" aria-pressed={picked[mode] === t.id} onClick={() => pick(mode, t.id)}>
                    <span className="swatch" {...{ [`data-${mode}`]: t.id }} aria-hidden="true"><i /><b /></span>
                    <span className="theme-name">{t.name}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </Dialog>
  );
}
