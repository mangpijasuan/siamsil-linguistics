import Link from "next/link";
import { LITERATURE_PLANS } from "@/lib/literature";

export default function LiteraturePlans() {
  return <section className="literature-plans" aria-labelledby="literature-plans-title">
    <div className="literature-section-head"><p className="literature-kicker">ACCESS & MEMBERSHIP</p><h2 id="literature-plans-title">Knowledge for everyone. More when you need it.</h2><p>Essential language and scripture tools remain free. Paid plans are planned, with billing through Siamsil Pay when available.</p></div>
    <div className="literature-plan-grid">{LITERATURE_PLANS.map(plan => <article className={`literature-plan${plan.name === "Pro" ? " literature-plan-pro" : ""}`} key={plan.name}>
      <span className="literature-status">{plan.status}</span><h3>{plan.name}</h3><p className="literature-price"><strong>{plan.monthly}</strong><span>/ month</span></p><p className="literature-annual">{plan.name === "Free" ? "No subscription required" : `${plan.annual} / year · planned`}</p>
      <ul>{plan.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
      {plan.name === "Free" ? <Link className="literature-action" href="/products">Explore free tools →</Link> : <p className="literature-plan-note">Not available for purchase yet</p>}
    </article>)}</div>
    <p className="literature-caption">Paid books are separate purchases. Planned AI usage limits and billing terms will be confirmed before subscriptions open.</p>
  </section>;
}
