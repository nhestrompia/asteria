import type { PropsWithChildren } from "react";
import { useEffect, useRef, useState } from "react";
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
  const mobileSections = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sections = navigation.flatMap(([, href]) => {
      const element = document.querySelector<HTMLElement>(href);
      return element ? [{ href, element }] : [];
    });
    let frame = 0;
    const updateActiveSection = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const triggerLine = Math.min(180, window.innerHeight * 0.28);
        let current = defaultSection;
        for (const section of sections) {
          if (section.element.getBoundingClientRect().top <= triggerLine) current = section.href;
        }
        if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2 && sections.length > 0) {
          current = sections[sections.length - 1].href;
        }
        setActiveSection(current);
      });
    };
    updateActiveSection();
    window.addEventListener("scroll", updateActiveSection, { passive: true });
    window.addEventListener("resize", updateActiveSection);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", updateActiveSection);
      window.removeEventListener("resize", updateActiveSection);
    };
  }, [defaultSection, location.pathname, navigation]);

  useEffect(() => {
    const centerActiveLink = () => {
      const container = mobileSections.current;
      const activeLink = container?.querySelector<HTMLAnchorElement>(`a[href="${activeSection}"]`);
      if (!container || !activeLink || container.clientWidth === 0) return;
      const containerBox = container.getBoundingClientRect();
      const activeBox = activeLink.getBoundingClientRect();
      const targetLeft = container.scrollLeft + activeBox.left - containerBox.left - (container.clientWidth - activeBox.width) / 2;
      container.scrollTo({
        left: targetLeft,
        behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    };
    const frame = window.requestAnimationFrame(centerActiveLink);
    const retry = window.setTimeout(centerActiveLink, 120);
    window.addEventListener("resize", centerActiveLink);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(retry);
      window.removeEventListener("resize", centerActiveLink);
    };
  }, [activeSection]);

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
          <div ref={mobileSections}>{navigation.map(sectionLink)}</div>
        </nav>
        {children}
      </div>
    </div>
  );
}
