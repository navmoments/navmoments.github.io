// The width of an element, kept up to date: charts are drawn at their real size, so their text never scales.
import { useLayoutEffect, useRef, useState, type RefObject } from "react";

export function useWidth<T extends HTMLElement = HTMLDivElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(Math.round(el.clientWidth));
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

// labels down one side of a chart, each as near its point as it can be without touching the next
export function spread<T extends { y: number }>(items: T[], gap: number, lo: number, hi: number): (T & { at: number })[] {
  const out = [...items].sort((a, b) => a.y - b.y).map((it) => ({ ...it, at: it.y }));
  let prev = lo - gap;
  for (const it of out) { it.at = Math.max(it.at, prev + gap); prev = it.at; }
  let next = hi + gap;
  for (let i = out.length - 1; i >= 0; i--) { out[i].at = Math.min(out[i].at, next - gap); next = out[i].at; }
  return out;
}

// true once the element has come into view (and stays so)
export function useInView<T extends HTMLElement = HTMLDivElement>(margin = "0px 0px -10% 0px"): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (!("IntersectionObserver" in window)) { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [seen, margin]);
  return [ref, seen];
}
