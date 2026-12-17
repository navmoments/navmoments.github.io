// The bar that stays at the top: the name, and the page's sections with the one in view marked; light on the page,
// dark over the footage.
import { useEffect, useState } from "react";
import { SUPP, asset, site } from "../lib/data";
import "./nav.css";

export const SECTIONS: [string, string][] = [
  ["questions", "Tasks"],
  ["lab", "Try a walk"],
  ["leaderboard", "Leaderboard"],
  ["results", "Results"],
  ["cases", "Failure cases"],
  ...(SUPP ? [] : [["cite", "Cite"] as [string, string]]),
];
const DARK = ["top", "lab"];

export default function Nav() {
  const [active, setActive] = useState<string | null>(null);
  const [dark, setDark] = useState(true);
  const [top, setTop] = useState(true);
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const h = 56;
      setTop(window.scrollY < 8);
      let cur: string | null = null;
      for (const [id] of SECTIONS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 140) cur = id;
      }
      setActive(cur);
      setDark(DARK.some((id) => { const r = document.getElementById(id)?.getBoundingClientRect(); return !!r && r.top <= h / 2 && r.bottom >= h / 2; }));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); cancelAnimationFrame(raf); };
  }, []);
  return (
    <nav className={`nav${dark ? " dark" : ""}${top ? " top" : ""}`} aria-label="Sections">
      <div className="wrap nav-row">
        <a className="brand" href="#top">
          <img src={asset("favicon.svg")} alt="" width="20" height="20" />
          {site.name}
        </a>
        <ul className="nav-links">
          {SECTIONS.map(([id, label]) => (
            <li key={id}><a href={`#${id}`} aria-current={active === id ? "true" : undefined}>{label}</a></li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
