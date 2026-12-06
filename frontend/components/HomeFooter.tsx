import Link from "next/link";
import BrandWordmark from "@/components/BrandWordmark";

const GROUPS = [
  { title: "Literature", links: [["Dictionary", "/zomidictionary"], ["Translate", "/zomitranslate"], ["Bible", "/bible"], ["Library", "/library"], ["Songs & Hymns", "/songs"], ["Learn", "/learning"], ["SI", "/chat"], ["Church Hub", "/church-manager/index.html"]] },
  { title: "Publishing & resources", links: [["Bookstore", "/bookstore"], ["Publisher", "/publisher"], ["Resources", "/resources"], ["About the Zomi language", "/zomi-language"], ["Products", "/products"], ["Services", "/services"], ["About", "/about"], ["Help", "/help"]] },
  { title: "Account", links: [["Plans & pricing", "/pricing"], ["Sign in", "/signin"], ["Sign up", "/signup"], ["Workspace & appearance", "/workspace"]] },
] as const;

export default function HomeFooter() {
  return (
    <footer className="sr-footer" role="contentinfo" aria-label="Siamsil footer">
      <div className="sr-footer-inner">
        <div className="sr-footer-grid">
          <div className="sr-footer-brand">
            <Link href="/" aria-label="Siamsil Literature home"><BrandWordmark variant="white" /></Link>
            <p>Siamsil Literature · A digital home for language, literature and cultural preservation.</p>
            <p className="sr-footer-language"><span>ISO 639-3</span> · Zomi</p>
            <p>Sources are identified where available. Unreviewed language material is labelled and source permissions govern its use.</p>
            <Link className="sr-footer-source" href="/resources">Source provenance →</Link>
          </div>
          {GROUPS.map(({ title, links }) => <nav key={title} aria-label={`Footer ${title}`}><h2>{title}</h2><ul>{links.map(([label, href]) => <li key={href}>{href.endsWith(".html") ? <a href={href}>{label}</a> : <Link href={href}>{label}</Link>}</li>)}</ul>{title === "Account" && <p className="sr-footer-account-note">Public accounts and paid subscriptions are not yet available. Workspace preferences are browser-local.</p>}</nav>)}
        </div>
        <div className="sr-footer-bottom"><p>© {new Date().getUTCFullYear()} Siamsil Technologies.</p><p>Source materials retain their respective rights and attribution.</p></div>
      </div>
    </footer>
  );
}
