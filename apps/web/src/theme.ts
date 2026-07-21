import { useEffect, useState } from "react";

export type Theme = "light" | "dark";

function preferredTheme(): Theme {
  const stored = localStorage.getItem("dossier-theme");
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(preferredTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("dossier-theme", theme);
  }, [theme]);

  return { theme, toggle: () => setTheme((current) => current === "dark" ? "light" : "dark") };
}
