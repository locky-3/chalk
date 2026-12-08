import { useCallback, useEffect, useState } from "react";
import { readStoredTheme, resolveTheme, storeTheme, systemPrefersDark, type ThemePref } from "./locale";

/** Theme preference (light | dark | system), persisted in localStorage["chalk.theme"]. */
export function useTheme(): [ThemePref, (t: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>(() => readStoredTheme());
  const [systemDark, setSystemDark] = useState<boolean>(() => systemPrefersDark());

  useEffect(() => {
    const mq = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const on = () => setSystemDark(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", resolveTheme(pref, systemDark));
  }, [pref, systemDark]);

  const set = useCallback((t: ThemePref) => {
    setPref(t);
    storeTheme(t);
  }, []);
  return [pref, set];
}
