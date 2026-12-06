"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/** Display preferences (theme, look). Never permissions. Persisted per browser, best effort only. */
export type Theme = "dark" | "light";
export type Look = "explorer" | "tech" | "forest" | "sunset";
export const LOOKS: Look[] = ["explorer", "tech", "forest", "sunset"];
interface Prefs { theme: Theme; look: Look; setTheme: (t: Theme) => void; setLook: (l: Look) => void }
const Ctx = createContext<Prefs>({ theme: "light", look: "explorer", setTheme: () => {}, setLook: () => {} });
// v2: „Gemeinsamer Takt“ makes the light theme the default for everyone (the old key held "dark").
const KEY = "familyos.display.v2";

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");
  const [look, setLook] = useState<Look>("explorer");
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<{ theme: Theme; look: Look }>;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration of a stored display preference
      if (v.theme === "light" || v.theme === "dark") setTheme(v.theme);
      if (v.look && LOOKS.includes(v.look)) setLook(v.look);
    } catch { /* storage unavailable: keep defaults */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ theme, look })); } catch { /* ignore */ }
    document.documentElement.dataset.foTheme = theme;
  }, [theme, look]);
  return <Ctx.Provider value={{ theme, look, setTheme, setLook }}>{children}</Ctx.Provider>;
}
export const usePrefs = () => useContext(Ctx);
