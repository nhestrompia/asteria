import { Moon, Sun } from "lucide-react";
import type { PropsWithChildren } from "react";
import { Link, useLocation } from "react-router-dom";

import { useTheme } from "../theme";

export function AppShell({ children }: PropsWithChildren) {
  const { theme, toggle } = useTheme();
  const location = useLocation();
  return (
    <div className="app-shell">
      <header className="masthead">
        <Link to="/" className="wordmark" aria-label="Research Dossier home">
          <span className="wordmark__mark" aria-hidden="true">RD</span>
          <span><strong>Research Dossier</strong><small>Evidence before interpretation</small></span>
        </Link>
        <div className="masthead__tools">
          {location.pathname !== "/" && <Link className="text-link" to="/">All investigations</Link>}
          <button className="icon-button" type="button" onClick={toggle} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>
            {theme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </button>
        </div>
      </header>
      {children}
    </div>
  );
}
