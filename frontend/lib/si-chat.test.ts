import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanPrompt, conversationTitle, sourceLabel } from "./si-chat.ts";

test("SI preserves source provenance without upgrading unreviewed content", () => {
  assert.match(sourceLabel({ type: "dictionary", source: "Dictionary", verified: false }), /Unreviewed/);
  assert.match(sourceLabel({ type: "dictionary", source: "Dictionary", verified: true }), /Reviewed/);
  assert.match(sourceLabel({ type: "parallel_corpus", verified: true }), /Unverified/);
  assert.equal(sourceLabel({ type: "bible", reference: "Reference", source: "Edition" }), "Bible · Reference · Edition");
});

test("prompt validation matches the backend limit and session titles are concise", () => {
  assert.equal(cleanPrompt("  hello  "), "hello");
  assert.equal(cleanPrompt(" "), null);
  assert.equal(cleanPrompt("x".repeat(1001)), null);
  assert.equal(cleanPrompt("x".repeat(1000))?.length, 1000);
  assert.equal(conversationTitle("  first\n second "), "first second");
  assert.ok(conversationTitle("x".repeat(80)).length <= 48);
});
