/** Public discovery routes use the website shell, not the personal app rail. */
export const PUBLIC_WEBSITE_ROUTES = ["/", "/signin", "/signup", "/products", "/services", "/resources", "/about", "/help", "/zomi-language", "/publisher", "/bookstore", "/pricing"] as const;

export function isWebsiteRoute(path: string): boolean {
  return PUBLIC_WEBSITE_ROUTES.some((route) => route === path);
}

export const PRODUCT_LINKS = [
  { label: "Dictionary", href: "/zomidictionary" },
  { label: "Translate", href: "/zomitranslate" },
  { label: "Bible", href: "/bible" },
  { label: "Library", href: "/library" },
  { label: "Songs & Hymns", href: "/songs" },
  { label: "Learn", href: "/learning" },
  { label: "SI", href: "/chat" },
  { label: "Church Hub", href: "/church-manager/index.html" },
] as const;

export const RESOURCE_LINKS = [
  { label: "Resources & sources", href: "/resources" },
  { label: "About Zomi", href: "/zomi-language" },
  { label: "Services", href: "/services" },
  { label: "Plans & pricing", href: "/pricing" },
  { label: "Help", href: "/help" },
] as const;

/** Informational roadmap only; never a checkout offer or entitlement source. */
export const LITERATURE_PLANS = [
  { name: "Free", monthly: "$0", annual: "$0", status: "Available today", features: ["Dictionary and Bible", "Songs & Hymns reader (authorized catalog when available)", "Stored translation lookup", "Reviewed learning phrases", "Browser-local workspace"] },
  { name: "Starter", monthly: "$4.99", annual: "$49.99", status: "Planned", features: ["Everything in Free", "Expanded AI assistance", "Writing and learning tools", "Basic research tools"] },
  { name: "Pro", monthly: "$19.99", annual: "$199.99", status: "Planned", features: ["Everything in Starter", "Advanced AI and research", "Professional publishing tools", "Higher planned usage limits"] },
] as const;
