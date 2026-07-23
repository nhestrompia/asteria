import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PropsWithChildren } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

type ScrollState = {
  canScroll: boolean;
  canScrollLeft: boolean;
  canScrollRight: boolean;
};

const restingState: ScrollState = {
  canScroll: false,
  canScrollLeft: false,
  canScrollRight: false,
};

export function HorizontalScroll({ children, label }: PropsWithChildren<{ label: string }>) {
  const viewport = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<ScrollState>(restingState);

  const updateState = useCallback(() => {
    const element = viewport.current;
    if (!element) return;
    const maxScroll = element.scrollWidth - element.clientWidth;
    setState({
      canScroll: maxScroll > 2,
      canScrollLeft: element.scrollLeft > 2,
      canScrollRight: element.scrollLeft < maxScroll - 2,
    });
  }, []);

  useEffect(() => {
    updateState();
    window.addEventListener("resize", updateState);
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(updateState);
    if (viewport.current) observer?.observe(viewport.current);
    return () => {
      window.removeEventListener("resize", updateState);
      observer?.disconnect();
    };
  }, [updateState]);

  const move = (direction: -1 | 1) => {
    const element = viewport.current;
    if (!element) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    element.scrollBy({
      left: direction * element.clientWidth * 0.72,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  return (
    <div className="horizontal-scroll">
      {state.canScroll && <div className="horizontal-scroll__controls" aria-label={`${label} column controls`}>
        <button type="button" disabled={!state.canScrollLeft} onClick={() => move(-1)} aria-label={`Show earlier columns in ${label}`}><ChevronLeft aria-hidden="true" /></button>
        <span>{state.canScrollLeft ? "Table columns" : "More columns"}</span>
        <button type="button" disabled={!state.canScrollRight} onClick={() => move(1)} aria-label={`Show later columns in ${label}`}><ChevronRight aria-hidden="true" /></button>
      </div>}
      <div
        ref={viewport}
        className="terminal-table-scroll"
        role={state.canScroll ? "region" : undefined}
        aria-label={state.canScroll ? `${label}, horizontally scrollable` : undefined}
        onScroll={updateState}
      >
        {children}
      </div>
    </div>
  );
}
