// Small parts every section uses: the paper's text with its inline styles, a task's icon, a model by its full name (no
// maker's logo anywhere on the page, a policy of 2026-12; the full name says who made it), a check or a cross, a row of exclusive choices, a switch, things that come in as they are scrolled to.
import { Fragment, useEffect, useRef, type ElementType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { icons, VARIANT } from "../lib/data";
import type { Rich as RichText, TaskId } from "../lib/types";

export function Rich({ parts }: { parts: RichText }) {
  return parts.map((p, i) =>
    p.b ? <strong key={i}>{p.t}</strong>
    : p.i ? <em key={i}>{p.t}</em>
    : p.code ? <code key={i}>{p.t}</code>
    : p.sub ? <sub key={i}>{p.t}</sub>
    : <Fragment key={i}>{p.t}</Fragment>);
}
export const plain = (parts: RichText) => parts.map((p) => p.t).join("");

// the figures' own drawings (Figures/icons/icons.js), coloured by the page's tokens
export function TaskIcon({ id, size = 40, flat = false }: { id: TaskId; size?: number; flat?: boolean }) {
  return <span className="task-icon" style={{ width: size, height: size }} aria-hidden="true"
               dangerouslySetInnerHTML={{ __html: icons[flat ? "flat" : "iso"][id] }} />;
}

// a variant by its full name, the reasoning effort in quieter text
export function Model({ id, effort = true }: { id: string; effort?: boolean }) {
  const v = VARIANT[id];
  return (
    <span className="model" title={v.maker}>
      <span>{v.name}</span>
      {effort && v.effort && <span className="effort">{v.effort}</span>}
    </span>
  );
}

export function Mark({ ok }: { ok: boolean }) {
  return (
    <svg className="mark" viewBox="0 0 16 16" role="img" aria-label={ok ? "right" : "wrong"}>
      <circle cx="8" cy="8" r="8" fill={ok ? "var(--c-good)" : "var(--c-bad)"} />
      <path d={ok ? "M4.5 8.3 L7 10.8 L11.6 5.6" : "M5.3 5.3 L10.7 10.7 M10.7 5.3 L5.3 10.7"} fill="none" stroke="#fff"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Segmented<K extends string | number>({ value, onChange, options, label }:
  { value: K; onChange: (k: K) => void; options: [K, ReactNode][]; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([k, text]) => (
        <button key={String(k)} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{text}</button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />
      {children}
    </label>
  );
}

// its children come in once, when they are first scrolled to
export function Reveal({ as: Tag = "div", className = "", children, ...rest }:
  { as?: ElementType; className?: string; children?: ReactNode; [k: string]: unknown }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) { el.classList.add("in"); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add("in"); io.disconnect(); } },
                                        { rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref} className={`reveal ${className}`} {...rest}>{children}</Tag>;
}

export function SectionHead({ eyebrow, title, children }: { eyebrow?: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <Reveal className="section-head">
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      <h2>{title}</h2>
      {children}
    </Reveal>
  );
}

const Chevron = ({ back }: { back?: boolean }) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={back ? "M12 4l-6 6 6 6" : "M8 4l6 6-6 6"} />
  </svg>
);
export { Chevron };

// a picture opened large over the page; Escape or a click beside it closes it, the arrow keys step where there is more
export function Lightbox({ onClose, onStep, children }: { onClose: () => void; onStep?: (d: number) => void; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (onStep && e.key === "ArrowLeft") onStep(-1);
      else if (onStep && e.key === "ArrowRight") onStep(1);
    };
    const was = document.body.style.overflow;
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = was; };
  }, [onClose, onStep]);
  const arrow = (d: number) => onStep && (
    <button type="button" className="lb-nav" onClick={(e) => { e.stopPropagation(); onStep(d); }} aria-label={d < 0 ? "Previous" : "Next"}>
      <Chevron back={d < 0} />
    </button>
  );
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" onClick={onClose}>
      <button type="button" className="lb-close" aria-label="Close">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
      </button>
      {arrow(-1) || <span />}
      <figure onClick={(e) => e.stopPropagation()}>{children}</figure>
      {arrow(1) || <span />}
    </div>,
    document.body);
}
