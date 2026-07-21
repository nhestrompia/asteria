import type { PropsWithChildren } from "react";
import { Link, useLocation } from "react-router-dom";

const dossierNav = [
  ["Finder chart", "#finder-chart"],
  ["Light curve", "#light-curve"],
  ["Findings", "#findings"],
  ["Evidence ledger", "#evidence-ledger"],
  ["Related literature", "#related-literature"],
] as const;

const indexNav = [
  ["Candidate ledger", "#investigation-ledger"],
  ["Verdict breakdown", "#verdict-breakdown"],
  ["Findings", "#general-findings"],
  ["Run settings", "#run-settings"],
  ["Verdict notes", "#verdict-notes"],
] as const;

function utcStamp(date: Date) {
  const day = date.toISOString().slice(0, 10);
  const time = date.toISOString().slice(11, 19);
  return { day, time };
}

export function AppShell({ children }: PropsWithChildren) {
  const location = useLocation();
  const detail = location.pathname.startsWith("/investigations/");
  const navigation = detail ? dossierNav : indexNav;
  const stamp = utcStamp(new Date());

  return (
    <div className="asteria-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="asteria-sidebar">
        <Link to="/" className="asteria-wordmark" aria-label="Asteria home">ASTERIA</Link>
        <nav aria-label="Page sections">
          {navigation.map(([label, href]) => <a key={href} href={href}>{label}</a>)}
        </nav>
        <footer>
          <span>Generated</span>
          <time dateTime={new Date().toISOString()}>{stamp.day}<br />{stamp.time} UTC</time>
          <span>by Asteria</span>
        </footer>
      </aside>
      <div className="asteria-stage">
        <nav className="asteria-mobile-nav" aria-label="Page sections">
          <Link to="/" aria-label="Asteria home">ASTERIA</Link>
          <div>{navigation.map(([label, href]) => <a key={href} href={href}>{label}</a>)}</div>
        </nav>
        {children}
      </div>
    </div>
  );
}
