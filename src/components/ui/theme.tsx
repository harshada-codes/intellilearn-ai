"use client";

import { useSyncExternalStore } from "react";
import { Monitor } from "lucide-react";

const preference = "intellilearn-theme";
const changed = "intellilearn-theme-change";
type Theme = "system" | "light" | "dark";

function getTheme(): Theme {
  const selected = document.documentElement.dataset.theme;
  return selected === "light" || selected === "dark" ? selected : "system";
}

function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

function syncStorage(event: StorageEvent) {
  if (event.key !== preference && event.key !== null) return;
  const value = event.newValue;
  setTheme(value === "light" || value === "dark" ? value : "system");
}

function subscribe(onChange: () => void) {
  function onStorage(event: StorageEvent) {
    syncStorage(event);
    onChange();
  }
  window.addEventListener(changed, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(changed, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function ThemeControl({ compact = false }: { compact?: boolean }) {
  const theme = useSyncExternalStore(subscribe, getTheme, (): Theme => "system");
  return <label className={"flex min-w-0 items-center gap-2 text-sm font-medium " + (compact ? "" : "justify-between")}>
    <Monitor aria-hidden="true" size={18} strokeWidth={1.75} className="shrink-0" />
    <span className={compact ? "sr-only" : "flex-1"}>Appearance</span>
    <select className="ui-field max-w-32 text-sm" value={theme} onChange={(event) => {
      const value = event.target.value as Theme;
      setTheme(value);
      try { localStorage.setItem(preference, value); } catch { /* Keep the current page preference. */ }
      window.dispatchEvent(new Event(changed));
    }}>
      <option value="system">System</option>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
    </select>
  </label>;
}
