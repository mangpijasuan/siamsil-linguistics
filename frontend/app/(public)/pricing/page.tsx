import type { Metadata } from "next";
import LiteraturePlans from "@/components/LiteraturePlans";

export const metadata: Metadata = { title: "Plans & pricing", description: "Free Siamsil Literature tools and planned Starter and Pro memberships.", alternates: { canonical: "/pricing" } };

export default function PricingPage() {
  return <div className="literature-page"><header className="literature-page-hero"><p className="literature-kicker">SIAMSIL LITERATURE</p><h1>Plans and pricing</h1><p>Keep exploring the language for free. Paid subscriptions are not active yet.</p></header><div className="literature-page-content"><LiteraturePlans /></div></div>;
}
