// The end of the page: how to cite the paper; the credits.
import { useState } from "react";
import { config, site } from "../lib/data";
import { Reveal, SectionHead } from "./parts";
import "./closing.css";

// an author as BibTeX lists one: the family name first (the last word of the name)
const bibName = (name: string) => { const w = name.trim().split(/\s+/); return w.length > 1 ? `${w[w.length - 1]}, ${w.slice(0, -1).join(" ")}` : name; };
const bibKey = () => (config.authors.length ? config.authors[0].name.trim().split(/\s+/).pop()!.toLowerCase() + config.year : "") + site.name.toLowerCase();
const bibtex = () => config.bibtex || [
  `@${config.arxiv ? "article" : "misc"}{${bibKey()},`,
  `  title   = {${site.name}: ${site.title}},`,
  `  author  = {${config.authors.length ? config.authors.map((a) => bibName(a.name)).join(" and ") : "Anonymous"}},`,
  ...(config.arxiv ? [`  journal = {arXiv preprint arXiv:${config.arxiv}},`] : []),
  `  year    = {${config.year}},`,
  ...(config.status ? [`  note   = {${config.status}}`] : []),
  `}`,
].join("\n");

export function Cite() {
  const [copied, setCopied] = useState(false);
  const text = bibtex();
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <section className="section" id="cite">
      <div className="wrap">
        <SectionHead title="Cite" />
        <Reveal className="bib">
          <pre><code>{text}</code></pre>
          <button type="button" className="btn" onClick={copy}>{copied ? "Copied" : "Copy BibTeX"}</button>
        </Reveal>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <p>{site.name}: {site.title}</p>
        <p className="muted">
          Footage from EgoWalk and from GrandTour by RSL, ETH Zürich, faces blurred, under each dataset's own licence. Model names are their makers' trademarks. Set in Inter (SIL Open Font License).
        </p>
      </div>
    </footer>
  );
}
