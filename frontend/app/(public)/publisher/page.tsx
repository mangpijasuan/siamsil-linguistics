import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Siamsil Publisher", description: "The upcoming Siamsil author and publishing platform.", alternates: { canonical: "/publisher" } };

export default function PublisherPage() {
  return <div className="literature-page"><header className="literature-page-hero"><p className="literature-kicker">SIAMSIL LITERATURE · IN DEVELOPMENT</p><h1>Publish your voice.</h1><p>Siamsil Publisher is being developed for authors who want to share their works, preserve knowledge and reach new readers.</p><Link className="literature-action" href="/library">Explore the existing library →</Link></header>
    <section className="literature-page-content"><h2>From manuscript to published work</h2><ol className="literature-steps"><li><strong>Write and submit</strong><p>Prepare your original work and a description of its sources.</p></li><li><strong>Grant documented rights</strong><p>Accept an approved, edition-specific license covering distribution, ML training and Siamsil Intelligence retrieval. Authors retain copyright.</p></li><li><strong>Editorial and rights review</strong><p>Publication requires verified permissions and a separate editorial decision.</p></li><li><strong>Publish and receive royalties</strong><p>Offer free or paid editions when storefront and Siamsil Pay services are ready.</p></li></ol><div className="literature-notice"><strong>Not accepting submissions yet.</strong> Author accounts, private manuscript storage, publishing agreements, royalty terms and payment infrastructure are still in development. No manuscript upload or payment is available here.</div><Link className="literature-action" href="/bookstore">See the Bookstore roadmap →</Link></section></div>;
}
