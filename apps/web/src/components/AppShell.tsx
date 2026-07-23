import type { PropsWithChildren } from "react";
import { useEffect, useState } from "react";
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
  const defaultSection = detail ? "#finder-chart" : "#general-findings";
  const [activeSection, setActiveSection] = useState(defaultSection);

  useEffect(() => {
    const validSections = new Set(navigation.map(([, href]) => href));
    const initialSection = validSections.has(window.location.hash as typeof defaultSection) ? window.location.hash : defaultSection;
    setActiveSection(initialSection);
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActiveSection(`#${visible[0].target.id}`);
    }, { rootMargin: "-12% 0px -68%", threshold: [0, 0.1, 0.35] });
    navigation.forEach(([, href]) => {
      const element = document.querySelector(href);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [defaultSection, location.pathname, navigation]);

  const sectionLink = ([label, href]: (typeof navigation)[number]) => <a key={href} href={href} className={activeSection === href ? "is-active" : undefined} aria-current={activeSection === href ? "location" : undefined} onClick={() => setActiveSection(href)}><span aria-hidden="true">◆</span>{label}</a>;

  return (
    <div className="asteria-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="asteria-sidebar">
        <Link to="/" className="asteria-wordmark" aria-label="Asteria home">ASTERIA</Link>
        <nav aria-label="Page sections">
          {navigation.map(sectionLink)}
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
          <div>{navigation.map(sectionLink)}</div>
        </nav>
        {children}
      </div>
    </div>
  );
}
