import Link from "next/link";
import { IconBook, IconLibrary, IconArrow } from "@/components/Icons";

export default function PublishingPreview() {
  return <section className="literature-publishing" aria-labelledby="literature-publishing-title">
    <div className="literature-section-head"><p className="literature-kicker">THE NEXT CHAPTER</p><h2 id="literature-publishing-title">Read, write and publish.</h2><p>A home for literature, authors and the next generation of readers.</p></div>
    <div className="literature-publishing-grid">
      <article className="literature-publishing-card"><span className="literature-publishing-icon"><IconLibrary size={28} /></span><span className="literature-status">In development</span><h3>Siamsil Bookstore</h3><p>Discover free and paid publications from authors, with a personal library for purchased editions when the marketplace opens.</p><Link href="/bookstore" className="literature-action">Explore the bookstore plan <IconArrow size={16} /></Link></article>
      <article className="literature-publishing-card"><span className="literature-publishing-icon"><IconBook size={28} /></span><span className="literature-status">In development</span><h3>Siamsil Publisher</h3><p>Authors will be able to submit manuscripts, publish with documented rights and receive royalties through Siamsil Pay.</p><Link href="/publisher" className="literature-action">Learn about publishing <IconArrow size={16} /></Link></article>
    </div>
  </section>;
}
