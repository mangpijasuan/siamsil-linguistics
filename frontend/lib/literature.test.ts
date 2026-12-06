import assert from "node:assert/strict";
import { test } from "node:test";
import { isWebsiteRoute, LITERATURE_PLANS, PRODUCT_LINKS, RESOURCE_LINKS } from "./literature.ts";

test("public information pages do not use personal app navigation", () => {
  for (const route of ["/", "/products", "/services", "/resources", "/about", "/help", "/publisher", "/bookstore", "/pricing"]) assert.equal(isWebsiteRoute(route), true);
  for (const route of ["/workspace", "/library", "/songs", "/bible", "/bible/search", "/zomidictionary", "/zomitranslate", "/chat", "/studio"]) assert.equal(isWebsiteRoute(route), false);
  assert.ok(PRODUCT_LINKS.every(({ href }) => !isWebsiteRoute(href)));
  assert.ok(RESOURCE_LINKS.every(({ href }) => isWebsiteRoute(href)));
});

test("Songs & Hymns is discoverable and remains on the free plan", () => {
  assert.ok(PRODUCT_LINKS.some(({ href, label }) => href === "/songs" && label === "Songs & Hymns"));
  assert.ok(LITERATURE_PLANS[0].features.some(feature => feature.includes("Songs & Hymns")));
});

test("paid plans retain approved proposed prices without claiming availability", () => {
  assert.deepEqual(LITERATURE_PLANS.map(({ monthly }) => monthly), ["$0", "$4.99", "$19.99"]);
  assert.ok(LITERATURE_PLANS.slice(1).every(({ status }) => status === "Planned"));
});
