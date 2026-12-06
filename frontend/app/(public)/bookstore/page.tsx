import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Siamsil Bookstore", description: "Discover the planned digital bookstore and explore available literature resources.", alternates: { canonical: "/bookstore" } };

export default function BookstorePage() {
  return <div className="literature-page"><header className="literature-page-hero"><p className="literature-kicker">SIAMSIL LITERATURE · IN DEVELOPMENT</p><h1>A bookstore for every reader.</h1><p>Discover original publications, support authors and build your personal digital library when the marketplace launches.</p><Link className="literature-action" href="/library">Browse the existing library →</Link></header><section className="literature-page-content"><h2>Featured publications</h2><div className="literature-notice"><strong>The catalog is not open yet.</strong><p>No books are currently offered for sale through Siamsil Bookstore. Purchases, personal entitlements and refunds will be supported through Siamsil Pay when available.</p></div><h2>Read today</h2><div className="literature-page-links"><Link href="/library">Library · Books and archives →</Link><Link href="/bible">Bible · Scripture and study →</Link><Link href="/resources">Resources · Sources and collections →</Link></div><Link className="literature-action" href="/publisher">Interested in publishing? →</Link></section></div>;
}
